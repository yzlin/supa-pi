import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = join(import.meta.dir, "..", "..");
const scope = [
  "AGENTS.md",
  "AGENTS.global.md",
  "CONTEXT.md",
  "CONTEXT-MAP.md",
  "README.md",
  "extensions",
  "skills",
  "prompts",
  "rules",
  "agents",
  "docs",
];

const markdownFiles = (path: string): string[] => {
  if (!existsSync(path)) {
    return [];
  }
  if (!statSync(path).isDirectory()) {
    return path.endsWith(".md") ? [path] : [];
  }
  return readdirSync(path)
    .filter((name) => name !== "node_modules" && !name.startsWith("."))
    .flatMap((name) => markdownFiles(join(path, name)));
};

// Pure: relative link targets in `markdown` that do not exist next to `file`.
export const brokenLinks = (file: string, markdown: string): string[] =>
  [
    ...markdown
      .replaceAll(/```[\s\S]*?```/g, "")
      .replaceAll(/`[^`\n]*`/g, "")
      .matchAll(/\]\(([^)\s]+)\)/g),
  ]
    .map(([, target]) => target)
    .filter((target) => !/^[a-z]+:/i.test(target) && !target.startsWith("#"))
    .filter(
      (target) =>
        !existsSync(resolve(dirname(file), target.split("#")[0] ?? "")),
    );

describe("agent-facing doc links", () => {
  it("flags a missing relative target and ignores URLs, anchors, and code", () => {
    const file = join(root, "README.md");
    expect(
      brokenLinks(
        file,
        "[a](skills/missing.md) [b](https://x.dev) [c](#top) [d](CONTEXT.md) `x](y)`\n```\n[e](gone.md)\n```",
      ),
    ).toEqual(["skills/missing.md"]);
  });

  it("every relative markdown link resolves", () => {
    const broken = scope
      .flatMap((path) => markdownFiles(join(root, path)))
      .flatMap((file) =>
        brokenLinks(file, readFileSync(file, "utf8")).map(
          (target) => `${relative(root, file)} -> ${target}`,
        ),
      );
    // Fix: point the link at the moved file, or, for a deleted file that a
    // historical note cites, at a commit-pinned GitHub URL.
    expect(broken).toEqual([]);
  });
});
