/**
 * Suppression guard: refuses agent `edit` and `write` calls that add a lint
 * or type suppression line without a stated reason.
 *
 * Agents copy the nearest example, so one unexplained suppression spreads.
 * Overrides: any suppression line passes with `allow-suppression: <reason>`;
 * lint lines also pass with the linter's own reason form (`-- <reason>` for
 * eslint/oxlint, `<rule>: <reason>` for biome). Only suppressions the call
 * adds count, per kind, so editing a line that already holds one passes.
 * Bash and script writes are not checked.
 *
 * Pattern text is joined from parts so no line here is itself a suppression;
 * the live guard would otherwise refuse edits to this file.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

interface SuppressionPattern {
  pattern: RegExp;
  /** The linter's own reason syntax, accepted like the override marker. */
  nativeReason?: RegExp;
}

const rx = (...parts: string[]) => new RegExp(parts.join(""), "u");

const PATTERNS: SuppressionPattern[] = [
  { pattern: rx("@ts", "-(?:ignore|expect-error|nocheck)\\b") },
  {
    pattern: rx("\\b(?:es|ox)lint", "-disable(?:-next-line|-line)?\\b"),
    nativeReason: /\s--\s+\S/u,
  },
  {
    pattern: rx("\\bbiome", "-ignore(?:-all|-start)?\\b"),
    nativeReason: rx("\\bbiome", "-ignore\\S*\\s+\\S+:\\s*\\S"),
  },
  { pattern: rx("#\\s*no", "qa\\b") },
  { pattern: rx("#\\s*type:", "\\s*ignore\\b") },
  { pattern: rx("#!?\\[al", "low\\(") },
  { pattern: rx("//\\s*no", "lint\\b") },
  { pattern: rx("\\bswiftlint", ":disable\\b") },
  { pattern: rx("@Suppress", "Warnings\\b") },
  // A type assertion: `any` then punctuation, line end, or a chained
  // `as`/`satisfies`, so English such as "as any other" passes.
  {
    pattern: rx(
      "\\bas\\s+",
      "any\\b(?=\\s*(?:$|[^\\w\\s$]|as\\b|satisfies\\b))",
    ),
  },
];

const OVERRIDE = "allow-suppression";
const overridePattern = rx(OVERRIDE, ":\\s*\\S");
const proseFilePattern = /\.(?:md|mdx|txt|rst)$/iu;

type ReadFile = (path: string) => string | null;

interface FileChange {
  path: string;
  removed: string[];
  added: string[];
}

const splitLines = (text: string) => text.split(/\r?\n/u);

const normalizePath = (path: string) =>
  path
    .trim()
    .replace(/^file:\/\//u, "")
    .replace(/^@/u, "");

/** Indexes of the PATTERNS a line uses without a stated reason. */
function unexplainedKinds(line: string): number[] {
  if (overridePattern.test(line)) {
    return [];
  }
  const kinds: number[] = [];
  for (const [index, { pattern, nativeReason }] of PATTERNS.entries()) {
    if (pattern.test(line) && !nativeReason?.test(line)) {
      kinds.push(index);
    }
  }
  return kinds;
}

/**
 * Added lines carrying a suppression kind that the change uses more often
 * than the text it replaces. Counting per kind, not per line, lets an edit
 * touch a line that already holds a suppression.
 */
function offendingLines(change: FileChange): string[] {
  const removedCounts = new Map<number, number>();
  for (const line of change.removed) {
    for (const kind of unexplainedKinds(line)) {
      removedCounts.set(kind, (removedCounts.get(kind) ?? 0) + 1);
    }
  }
  const offenders: string[] = [];
  for (const line of change.added) {
    let isNew = false;
    for (const kind of unexplainedKinds(line)) {
      const left = removedCounts.get(kind) ?? 0;
      if (left > 0) {
        removedCounts.set(kind, left - 1);
      } else {
        isNew = true;
      }
    }
    if (isNew) {
      offenders.push(line);
    }
  }
  return offenders;
}

/** Parses both unified edit dialects into per-file `-` and `+` rows. */
function unifiedChanges(text: string): FileChange[] {
  const changes: FileChange[] = [];
  let current: FileChange | undefined;
  const open = (path: string) => {
    current = { path: normalizePath(path), removed: [], added: [] };
    changes.push(current);
  };
  for (const line of splitLines(text)) {
    const codex = /^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/u.exec(line);
    if (codex?.[1]) {
      open(codex[1]);
      continue;
    }
    const row = /^\[(.+)\]\s*$/u.exec(line);
    if (row?.[1]) {
      open(row[1]);
      continue;
    }
    if (!current || line.startsWith("***")) {
      continue;
    }
    if (line.startsWith("+")) {
      current.added.push(line.slice(1));
    } else if (line.startsWith("-")) {
      current.removed.push(line.slice(1));
    }
  }
  return changes;
}

function changesFor(
  toolName: string,
  input: Record<string, unknown>,
  readFile: ReadFile,
): FileChange[] {
  const path = typeof input.path === "string" ? normalizePath(input.path) : "";
  if (toolName === "write") {
    if (!path || typeof input.content !== "string") {
      return [];
    }
    return [
      {
        path,
        removed: splitLines(readFile(path) ?? ""),
        added: splitLines(input.content),
      },
    ];
  }
  if (toolName !== "edit") {
    return [];
  }
  if (typeof input.text === "string") {
    return unifiedChanges(input.text);
  }
  const edits: unknown[] = Array.isArray(input.edits)
    ? input.edits
    : [{ oldText: input.oldText, newText: input.newText }];
  const removed: string[] = [];
  const added: string[] = [];
  for (const edit of edits) {
    if (typeof edit !== "object" || edit === null) {
      continue;
    }
    const { oldText, newText } = edit as Record<string, unknown>;
    if (typeof oldText === "string") {
      removed.push(...splitLines(oldText));
    }
    if (typeof newText === "string") {
      added.push(...splitLines(newText));
    }
  }
  return path ? [{ path, removed, added }] : [];
}

export function getSuppressionMessage(
  toolName: string,
  input: Record<string, unknown>,
  readFile: ReadFile,
): string | null {
  const offenders: string[] = [];
  for (const change of changesFor(toolName, input, readFile)) {
    if (proseFilePattern.test(change.path)) {
      continue;
    }
    for (const line of offendingLines(change)) {
      offenders.push(`  ${change.path}: ${line.trim()}`);
    }
  }
  if (offenders.length === 0) {
    return null;
  }
  return [
    "Error: this call adds a lint or type suppression without a reason.",
    ...offenders,
    "",
    "  Fix the cause instead: correct the type, narrow the value, or fix the lint.",
    "  If the suppression is truly needed, state why on the same line:",
    `    ${OVERRIDE}: <reason>`,
    "  or the linter's own form: `-- <reason>` on eslint/oxlint lines,",
    "  `<rule>: <reason>` on biome lines.",
    "",
  ].join("\n");
}

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", (event, ctx) => {
    if (event.toolName !== "edit" && event.toolName !== "write") {
      return;
    }
    const readFile: ReadFile = (path) => {
      try {
        return readFileSync(resolve(ctx.cwd, path), "utf8");
      } catch {
        return null;
      }
    };
    const message = getSuppressionMessage(
      event.toolName,
      event.input,
      readFile,
    );
    if (message) {
      return { block: true, reason: message };
    }
  });
}
