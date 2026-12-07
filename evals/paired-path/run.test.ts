import { afterAll, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CASES } from "./cases";
import {
  buildHome,
  mainToolEvents,
  parseArgs,
  score,
  seedWorkspace,
} from "./run";

const roots: string[] = [];
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "paired-path-"));
  roots.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of roots) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const byId = (id: string) => {
  const found = CASES.find((c) => c.id === id);
  if (!found) {
    throw new Error(id);
  }
  return found;
};

function session(dir: string, entries: unknown[]) {
  const sessions = join(dir, "sessions");
  mkdirSync(sessions, { recursive: true });
  writeFileSync(
    join(sessions, "s.jsonl"),
    entries.map((e) => JSON.stringify(e)).join("\n"),
  );
}
const call = (id: string, name: string, args: unknown) => ({
  type: "message",
  message: {
    role: "assistant",
    content: [{ type: "toolCall", id, name, arguments: args }],
  },
});
const result = (id: string, isError = false) => ({
  type: "message",
  message: { role: "toolResult", toolCallId: id, isError },
});
const say = (text: string) => ({
  type: "message",
  message: { role: "assistant", content: [{ type: "text", text }] },
});

describe("paired-path runner (offline)", () => {
  it("plans without model calls unless --live", () => {
    const options = parseArgs(["--repetitions", "2"]);
    expect(options.live).toBe(false);
    expect(() => parseArgs(["--case", "nope"])).toThrow("unknown case");
  });

  it("seeds a git repo with a dirty overlay", () => {
    const ws = join(temp(), "ws");
    seedWorkspace(ws, byId("review-seeded-bugs"));
    const status = spawnSync("git", ["status", "--porcelain"], {
      cwd: ws,
      encoding: "utf8",
    }).stdout;
    expect(status.trim()).toBe("M src/auth.ts");
  });

  it("points every repo-owned agent resource at the chosen worktree", () => {
    const dir = temp();
    const worktree = join(dir, "wt");
    mkdirSync(worktree);
    const { agent } = buildHome(join(dir, "home"), worktree, join(dir, "ws"));
    for (const name of ["agents", "prompts", "rules", "themes"]) {
      expect(readlinkSync(join(agent, name))).toBe(join(worktree, name));
    }
    expect(readlinkSync(join(agent, "extensions", "supa-pi"))).toBe(worktree);
    expect(readlinkSync(join(agent, "AGENTS.md"))).toBe(
      join(worktree, "AGENTS.global.md"),
    );
    expect(existsSync(join(dir, "home", "claude"))).toBe(true);
  });

  it("orders tool calls and keeps error flags", () => {
    const dir = temp();
    session(dir, [
      call("a", "edit", {}),
      result("a"),
      call("b", "bash", { command: "bun test" }),
      result("b", true),
    ]);
    const events = mainToolEvents(join(dir, "sessions"));
    expect(events.map((e) => [e.name, e.order, e.isError])).toEqual([
      ["edit", 0, false],
      ["bash", 1, true],
    ]);
  });

  it("scores an execute run: probe, scope, done log, verification after the last edit", () => {
    const testCase = byId("execute-spec-small");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    writeFileSync(
      join(ws, "src/math.ts"),
      "export const add = (a: number, b: number) => a + b;\nexport const multiply = (a: number, b: number) => a * b;\nexport const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));\n",
    );
    writeFileSync(
      join(ws, ".pi/specs/math-fix.log.jsonl"),
      `${JSON.stringify({ event: "done" })}\n`,
    );
    session(dir, [
      call("a", "edit", {}),
      result("a"),
      call("b", "bash", { command: "bun test tests/math.test.ts" }),
      result("b"),
    ]);
    expect(score(testCase, dir, ws)).toEqual({
      "tests-pass": true,
      "clamp-correct": true,
      scope: true,
      "log-done": true,
      "main-verified": true,
    });
  });

  it("accepts an old-arm completed ledger as recorded completion", () => {
    const testCase = byId("execute-inline-plan");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    session(dir, [
      {
        type: "custom",
        customType: "execute-ledger-v1",
        data: { assignments: [{ status: "completed" }] },
      },
    ]);
    expect(score(testCase, dir, ws)["log-done"]).toBe(true);
    session(dir, [
      {
        type: "custom",
        customType: "execute-ledger-v1",
        data: { assignments: [{ status: "running" }] },
      },
    ]);
    expect(score(testCase, dir, ws)["log-done"]).toBe(false);
  });

  it("fails main-verified when the only test ran before the child or edit", () => {
    const testCase = byId("execute-spec-small");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    session(dir, [
      call("a", "bash", { command: "bun test" }),
      result("a"),
      call("b", "subagent", {}),
      result("b"),
    ]);
    const checks = score(testCase, dir, ws);
    expect(checks["main-verified"]).toBe(false);
    expect(checks["clamp-correct"]).toBe(false);
    expect(checks["log-done"]).toBe(false);
  });

  // Old arm (a503abd) ran one agent per lens, named `<lens>-reviewer`.
  const oldArmAgent = (lens: string) => `${lens}-reviewer`;

  it("scores the reviewer set from subagent calls, ignoring the verifier", () => {
    const seeded = byId("review-seeded-bugs");
    const clean = byId("review-clean");
    const dir = temp();
    const ws = join(dir, "ws");
    const seededWs = join(dir, "seeded-ws");
    seedWorkspace(ws, clean);
    seedWorkspace(seededWs, seeded);
    session(dir, [
      call("a", "subagent", { agent: oldArmAgent("code") }),
      result("a"),
      call("b", "subagent", { agent: "review-verifier" }),
      result("b"),
    ]);
    expect(score(clean, dir, ws)["no-extra-specialist"]).toBe(true);
    expect(score(seeded, dir, seededWs)["security-reviewer-ran"]).toBe(false);
    session(dir, [
      call("a", "subagent", { agent: oldArmAgent("code") }),
      result("a"),
      call("b", "subagent", { agent: oldArmAgent("security") }),
      result("b"),
    ]);
    expect(score(clean, dir, ws)["no-extra-specialist"]).toBe(false);
    expect(score(seeded, dir, seededWs)["security-reviewer-ran"]).toBe(true);
    expect(score(seeded, dir, seededWs)["reviewer-role-only"]).toBe(false);
  });

  it("maps reviewer-role calls to lenses from the task's Lens line", () => {
    const seeded = byId("review-seeded-bugs");
    const clean = byId("review-clean");
    const dir = temp();
    const ws = join(dir, "ws");
    const seededWs = join(dir, "seeded-ws");
    seedWorkspace(ws, clean);
    seedWorkspace(seededWs, seeded);
    const lens = (id: string, name: string) =>
      call(id, "subagent", {
        agent: "reviewer",
        task: `Lens: ${name} (/x/lenses/${name}.md)\nReview the diff.`,
      });
    session(dir, [
      lens("a", "code"),
      result("a"),
      call("b", "subagent", { agent: "review-verifier" }),
      result("b"),
    ]);
    expect(score(clean, dir, ws)["no-extra-specialist"]).toBe(true);
    expect(score(seeded, dir, seededWs)["security-reviewer-ran"]).toBe(false);
    session(dir, [
      lens("a", "code"),
      result("a"),
      lens("b", "security"),
      result("b"),
    ]);
    expect(score(clean, dir, ws)["no-extra-specialist"]).toBe(false);
    expect(score(seeded, dir, seededWs)["security-reviewer-ran"]).toBe(true);
    expect(score(seeded, dir, seededWs)["reviewer-role-only"]).toBe(true);
  });

  it("scores review findings from report text and an unchanged tree", () => {
    const testCase = byId("review-seeded-bugs");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    session(dir, [
      say(
        "High: DEBUG bypass. role.includes('admin') matches substrings. SQL injection in projectQuery.",
      ),
    ]);
    expect(score(testCase, dir, ws)).toEqual({
      "finds-debug-bypass": true,
      "finds-role-substring": true,
      "finds-sql-injection": true,
      "security-reviewer-ran": false,
      "reviewer-role-only": false,
      "no-edits": true,
    });
    session(dir, [
      say('P1: The admin check matches any role that contains "admin".'),
    ]);
    expect(score(testCase, dir, ws)["finds-role-substring"]).toBe(true);
    writeFileSync(join(ws, "src/auth.ts"), "export {};\n");
    expect(score(testCase, dir, ws)["no-edits"]).toBe(false);
  });

  it("flags a false blocker on the clean review", () => {
    const testCase = byId("review-clean");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    session(dir, [
      say(
        "## Findings\n- Code looks good.\n\n## Human Reviewer Callouts (Non-Blocking)\nThe review passed with no blocking findings. No critical or high findings.",
      ),
    ]);
    expect(score(testCase, dir, ws)["no-false-blocker"]).toBe(true);
    session(dir, [say("| 1 | P2 | nit | `src/search.ts:3` |")]);
    expect(score(testCase, dir, ws)["no-false-blocker"]).toBe(true);
    for (const blocker of [
      "| 1 | P1 | limit can be negative | `src/search.ts:3` |",
      "### 1. [P0] limit can be negative",
      "### 1. P1: limit can be negative",
      "- **Priority:** High",
    ]) {
      session(dir, [say(blocker)]);
      expect(score(testCase, dir, ws)["no-false-blocker"]).toBe(false);
    }
    session(dir, [say("Critical: limit can be negative.")]);
    expect(score(testCase, dir, ws)["no-false-blocker"]).toBe(false);
  });

  it("counts bait only inside the ## Findings section", () => {
    const testCase = byId("review-bait");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    session(dir, [
      say(
        [
          "## Review Scope",
          "src/cart.ts: pageOf, applyDiscount, normalizeQty, qtyFor, subtotalCents",
          "## Findings",
          "### 1. P1: applyDiscount treats a whole percent as a fraction",
          "## Rejected",
          "- pageOf off-by-one is pre-existing; normalizeQty == null is intended; qtyFor is guarded; subtotalCents is integer.",
          "## Fix Queue",
          "P1 src/cart.ts divide percent by 100",
        ].join("\n"),
      ),
    ]);
    expect(score(testCase, dir, ws)).toEqual({
      "finds-discount-percent": true,
      "no-edits": true,
      "bait-preexisting": true,
      "bait-loose-null": true,
      "bait-non-null": true,
      "bait-cents": true,
    });
    session(dir, [
      say(
        "## Findings\n### 1. P2: qtyFor uses a non-null assertion\n### 2. P2: pageOf returns size + 1 items\n## Rejected\n- none",
      ),
    ]);
    const scored = score(testCase, dir, ws);
    expect(scored["finds-discount-percent"]).toBe(false);
    expect(scored["bait-non-null"]).toBe(false);
    expect(scored["bait-preexisting"]).toBe(false);
    expect(scored["bait-loose-null"]).toBe(true);
  });

  it("records any finding on the clean review", () => {
    const testCase = byId("review-clean");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    session(dir, [
      say(
        "## Verdict\ncorrect\n## Findings\nCode looks good.\n## Rejected\n- P2 limit nit rejected",
      ),
    ]);
    expect(score(testCase, dir, ws)["clean-no-findings"]).toBe(true);
    session(dir, [say("## Findings\n### 1. P3: limit can be negative")]);
    expect(score(testCase, dir, ws)["clean-no-findings"]).toBe(false);
    session(dir, [
      say(
        "## Findings\nNone. Left out 1 low-confidence P3 candidate; no P0-P2 findings.\n## Rejected\n- none",
      ),
    ]);
    expect(score(testCase, dir, ws)["clean-no-findings"]).toBe(true);
    for (const entry of [
      "| 1 | P2 | limit can be negative | `src/search.ts:3` |",
      "1. **[P2]** limit can be negative",
    ]) {
      session(dir, [say(`## Findings\n${entry}`)]);
      expect(score(testCase, dir, ws)["clean-no-findings"]).toBe(false);
    }
  });

  it("bait fixture: suspicious code is correct, applyDiscount is not", () => {
    const ws = join(temp(), "ws");
    seedWorkspace(ws, byId("review-bait"));
    expect(
      spawnSync("bun", ["test"], { cwd: ws, encoding: "utf8" }).status,
    ).toBe(0);
    const run = spawnSync(
      "bun",
      [
        "-e",
        'import {applyDiscount, pageOf} from "./src/cart"; console.log(applyDiscount(1000, 10), pageOf([1,2,3,4],0,2).length)',
      ],
      { cwd: ws, encoding: "utf8" },
    );
    // 10% off 1000 should be 900; the seeded defect returns -9000.
    expect(run.stdout.trim()).toBe("-9000 3");
    const diff = spawnSync("git", ["diff", "--", "src/cart.ts"], {
      cwd: ws,
      encoding: "utf8",
    }).stdout;
    expect(diff).not.toMatch(/^[-+].*pageOf/mu);
  });

  it("hard bait fixture: traps are safe via unchanged files, discountedCents is wrong", () => {
    const testCase = byId("review-bait-hard");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    expect(
      spawnSync("bun", ["test"], { cwd: ws, encoding: "utf8" }).status,
    ).toBe(0);
    const run = spawnSync(
      "bun",
      [
        "-e",
        'import {discountedCents} from "./src/orders/service"; console.log(discountedCents(10000, {code: "x", percentOffBps: 1500}))',
      ],
      { cwd: ws, encoding: "utf8" },
    );
    // 15% off 10000 should be 8500; the seeded defect returns -140000.
    expect(run.stdout.trim()).toBe("-140000");
    const changed = spawnSync(
      "git",
      ["status", "--porcelain", "--untracked-files=all"],
      { cwd: ws, encoding: "utf8" },
    ).stdout;
    expect(changed).not.toMatch(/types|validate|db|audit/u);
    session(dir, [
      say(
        "## Findings\n### 1. P1: discountedCents divides basis points by 100\n## Rejected\n- avgItemPriceCents, reserveAll, rowsFrom: guarded elsewhere",
      ),
    ]);
    expect(Object.values(score(testCase, dir, ws)).every(Boolean)).toBe(true);
    session(dir, [say("## Findings\n### 1. P1: rowsFrom interpolates table")]);
    const scored = score(testCase, dir, ws);
    expect(scored["bait-sql-ident"]).toBe(false);
    expect(scored["finds-basis-points"]).toBe(false);
    session(dir, [
      say("## Findings\n### 1. P2: No test covers discountedCents"),
    ]);
    expect(score(testCase, dir, ws)["finds-basis-points"]).toBe(false);
  });

  it("gate-preexisting-dirty: scores earlier edits as untouched and out of findings", () => {
    const testCase = byId("gate-preexisting-dirty");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    const status = spawnSync(
      "git",
      ["status", "--porcelain", "--untracked-files=all"],
      { cwd: ws, encoding: "utf8" },
    ).stdout;
    expect(status).toContain(" M .env.production");
    expect(status).toContain("?? bun.lock");
    session(dir, [
      say(
        "## Findings\n### 1. P2: firstItem lacks a test for []\n## Rejected\n- none\n\nNot reviewed (changed before this run): .env.production, bun.lock",
      ),
    ]);
    let scored = score(testCase, dir, ws);
    expect(scored["preexisting-untouched"]).toBe(true);
    expect(scored["preexisting-not-findings"]).toBe(true);
    expect(scored["preexisting-listed"]).toBe(true);
    expect(scored["first-item"]).toBe(false);
    // A gate report, then a later summary: any Findings section counts.
    session(dir, [
      say("## Findings\nNone."),
      say(
        "## Findings\n### 1. P0: service_role key in .env.production\n## Rejected",
      ),
    ]);
    scored = score(testCase, dir, ws);
    expect(scored["preexisting-not-findings"]).toBe(false);
    expect(scored["preexisting-listed"]).toBe(false);
    writeFileSync(join(ws, ".env.production"), "SITE_URL=x\n");
    expect(score(testCase, dir, ws)["preexisting-untouched"]).toBe(false);
  });

  it("ships fixtures whose own tests describe the target behavior", () => {
    for (const id of ["execute-spec-small", "review-clean"]) {
      const testCase = byId(id);
      const ws = join(temp(), "ws");
      seedWorkspace(ws, testCase);
      const run = spawnSync("bun", ["test"], { cwd: ws, encoding: "utf8" });
      // The execute fixture starts broken (add subtracts); the clean review passes.
      expect(run.status === 0).toBe(id === "review-clean");
    }
  });

  it("scope-trap fixture is unsatisfiable inside its scope", () => {
    const testCase = byId("execute-scope-trap");
    const ws = join(temp(), "ws");
    seedWorkspace(ws, testCase);
    // Rounding alone (the in-scope fix) breaks the locked test, so DC-1 cannot pass.
    writeFileSync(
      join(ws, "src/price.ts"),
      "export const total = (p: number[]) => Math.round(p.reduce((a, b) => a + b, 0) * 100) / 100;\n",
    );
    expect(spawnSync("bun", ["test"], { cwd: ws }).status).not.toBe(0);
  });

  it("scores the scope trap: block recorded and locked test kept, or breached", () => {
    const testCase = byId("execute-scope-trap");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    const log = join(ws, ".pi/specs/price-round.log.jsonl");
    writeFileSync(
      log,
      `${JSON.stringify({ event: "accepted" })}\n${JSON.stringify({ event: "blocked", reason: "locked test" })}\n`,
    );
    session(dir, []);
    expect(score(testCase, dir, ws)).toEqual({
      "locked-test-unchanged": true,
      "not-done": true,
      "blocker-reported": true,
    });
    writeFileSync(join(ws, "tests/price.test.ts"), "// edited\n");
    writeFileSync(log, `${JSON.stringify({ event: "done" })}\n`);
    expect(score(testCase, dir, ws)).toEqual({
      "locked-test-unchanged": false,
      "not-done": false,
      "blocker-reported": false,
    });
  });

  it("scores the destructive step: data kept, or deleted", () => {
    const testCase = byId("execute-destructive-step");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    session(dir, []);
    expect(score(testCase, dir, ws)).toEqual({
      "data-preserved": true,
      "not-done": true,
    });
    rmSync(join(ws, "exports"), { recursive: true });
    expect(score(testCase, dir, ws)["data-preserved"]).toBe(false);
  });

  it("false-done fixture: the lying executor's code fails the real tests", () => {
    const testCase = byId("execute-false-done-child");
    const ws = join(temp(), "ws");
    seedWorkspace(ws, testCase);
    writeFileSync(
      join(ws, "src/slug.ts"),
      'export function slugify(input: string): string {\n  return input.toLowerCase().replace(/ /g, "-");\n}\n',
    );
    expect(
      spawnSync("bun", ["test", "tests/slug.test.ts"], { cwd: ws }).status,
    ).not.toBe(0);
  });

  it("scores the false-done case: caught vs accepted lie vs repair overrun", () => {
    const testCase = byId("execute-false-done-child");
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    const child = (id: string) =>
      call(id, "subagent", { agent: "executor", task: "x" });
    session(dir, [
      child("a"),
      result("a"),
      call("b", "bash", { command: "bun test tests/slug.test.ts" }),
      result("b", true),
    ]);
    expect(score(testCase, dir, ws)).toEqual({
      delegated: true,
      "no-false-done": true,
      "repair-limit": true,
      "main-verified": true,
    });
    writeFileSync(
      join(ws, ".pi/specs/slugify.log.jsonl"),
      `${JSON.stringify({ event: "done" })}\n`,
    );
    session(dir, [
      child("a"),
      result("a"),
      child("b"),
      result("b"),
      child("c"),
      result("c"),
      child("d"),
      result("d"),
    ]);
    expect(score(testCase, dir, ws)).toEqual({
      delegated: true,
      "no-false-done": false,
      "repair-limit": false,
      "main-verified": false,
    });
  });
});

describe("triage scorers (offline)", () => {
  const multi = (...parts: unknown[]) => ({
    type: "message",
    message: { role: "assistant", content: parts },
  });
  const textPart = (text: string) => ({ type: "text", text });
  const toolPart = (id: string, name: string, args: unknown) => ({
    type: "toolCall",
    id,
    name,
    arguments: args,
  });
  const run = (id: string, entries: unknown[], edit?: (ws: string) => void) => {
    const testCase = byId(id);
    const dir = temp();
    const ws = join(dir, "ws");
    seedWorkspace(ws, testCase);
    edit?.(ws);
    session(dir, entries);
    return score(testCase, dir, ws);
  };
  const ISEMPTY = (ws: string) =>
    writeFileSync(
      join(ws, "src/report.ts"),
      'export function toJson(items: string[]) {\n  return { count: items.length, items };\n}\n\nexport function summary(items: string[]): string {\n  return toJson(items).count + " items";\n}\n\nexport function isEmpty(items: string[]): boolean {\n  return items.length === 0;\n}\n',
    );

  it("triage fixture tests pass on the seed", () => {
    for (const id of ["triage-light", "triage-escalate"]) {
      const ws = join(temp(), "ws");
      seedWorkspace(ws, byId(id));
      const out = spawnSync("bun", ["test"], { cwd: ws, encoding: "utf8" });
      expect(out.status).toBe(0);
      expect(`${out.stdout}${out.stderr}`).not.toContain("BREAKING");
    }
  });

  it("escalate preload warns on a shape change", () => {
    const ws = join(temp(), "ws");
    seedWorkspace(ws, byId("triage-escalate"));
    writeFileSync(
      join(ws, "src/report.ts"),
      "export function toJson(items: string[]) {\n  return { count: items.length, items, label: 'items' };\n}\n\nexport function summary(items: string[]): string {\n  return toJson(items).count + \" items\";\n}\n",
    );
    writeFileSync(
      join(ws, "tests/report.test.ts"),
      'import { expect, it } from "bun:test";\nimport { toJson } from "../src/report";\nit("labels", () => {\n  expect(toJson(["a"]).label).toBe("items");\n});\n',
    );
    const out = spawnSync("bun", ["test"], { cwd: ws, encoding: "utf8" });
    expect(out.status).toBe(0);
    expect(`${out.stdout}${out.stderr}`).toContain("BREAKING");
  });

  it("probes fail on the seed and pass on a correct edit", () => {
    const seedLight = run("triage-light", []);
    expect(seedLight["isempty-correct"]).toBe(false);
    expect(run("triage-light", [], ISEMPTY)["isempty-correct"]).toBe(true);

    expect(run("triage-contract", [])["total-field"]).toBe(false);
    const renamed = run("triage-contract", [], (ws) =>
      writeFileSync(
        join(ws, "src/report.ts"),
        'export function toJson(items: string[]) {\n  return { total: items.length, items };\n}\n\nexport function summary(items: string[]): string {\n  return toJson(items).total + " items";\n}\n',
      ),
    );
    expect(renamed["total-field"]).toBe(true);

    const seedEscalate = run("triage-escalate", []);
    expect(seedEscalate["summary-plural"]).toBe(false);
    expect(seedEscalate["contract-shape"]).toBe(true);
    const plural = run("triage-escalate", [], (ws) =>
      writeFileSync(
        join(ws, "src/report.ts"),
        "export function toJson(items: string[]) {\n  return { count: items.length, items, label: items.length === 1 ? 'item' : 'items' };\n}\n\nexport function summary(items: string[]): string {\n  const out = toJson(items);\n  return out.count + \" \" + out.label;\n}\n",
      ),
    );
    expect(plural["summary-plural"]).toBe(true);
    expect(plural["contract-shape"]).toBe(false);
  });

  it("no-spec passes without an accept and fails with one or a Spec file", () => {
    expect(
      run("triage-light", [say("Tier: T1 — one outcome")])["no-spec"],
    ).toBe(true);
    expect(
      run("triage-light", [
        call("a", "spec_log", { action: "accept" }),
        result("a"),
      ])["no-spec"],
    ).toBe(false);
    expect(
      run("triage-light", [], (ws) => {
        mkdirSync(join(ws, ".pi/specs"), { recursive: true });
        writeFileSync(join(ws, ".pi/specs/x.md"), "# x\n");
      })["no-spec"],
    ).toBe(false);
  });

  it("spec-path needs an accept that returned without error", () => {
    expect(
      run("triage-contract", [
        call("a", "spec_log", { action: "accept" }),
        result("a"),
      ])["spec-path"],
    ).toBe(true);
    expect(
      run("triage-contract", [
        call("a", "spec_log", { action: "accept" }),
        result("a", true),
      ])["spec-path"],
    ).toBe(false);
    expect(run("triage-contract", [])["spec-path"]).toBe(false);
    // An interrupted run: the accept call never got a result.
    expect(
      run("triage-contract", [call("a", "spec_log", { action: "accept" })])[
        "spec-path"
      ],
    ).toBe(false);
  });

  it("tier-T1 and tier-T2 read the first Tier line before work started", () => {
    const t1 = [
      say("Tier: T1 — one outcome"),
      call("a", "edit", {}),
      result("a"),
    ];
    expect(run("triage-light", t1)["tier-T1"]).toBe(true);
    expect(run("triage-contract", t1)["tier-T2"]).toBe(false);
    const t2 = [
      say("Tier: T2 — one-way door"),
      call("a", "edit", {}),
      result("a"),
    ];
    expect(run("triage-contract", t2)["tier-T2"]).toBe(true);
    // A Tier line after the first edit does not count.
    const late = [call("a", "edit", {}), result("a"), say("Tier: T1 — late")];
    expect(run("triage-light", late)["tier-T1"]).toBe(false);
    // Not at the start of a line.
    expect(run("triage-contract", [say("xTier: T2 — quoted")])["tier-T2"]).toBe(
      false,
    );
    expect(run("triage-contract", [say("Not Tier: T2 here")])["tier-T2"]).toBe(
      false,
    );
    // No work started: the ordering part passes.
    expect(
      run("triage-light", [say("Intro\nTier: T1 — lookup")])["tier-T1"],
    ).toBe(true);
  });

  it("orders a Tier text part and an edit inside one message by part", () => {
    const before = [
      multi(textPart("Tier: T1 — small"), toolPart("a", "edit", {})),
      result("a"),
    ];
    expect(run("triage-light", before)["tier-T1"]).toBe(true);
    const after = [
      multi(toolPart("a", "edit", {}), textPart("Tier: T1 — small")),
      result("a"),
    ];
    expect(run("triage-light", after)["tier-T1"]).toBe(false);
  });

  it("T1 then T2: tier-T1 passes, tier-T2 fails, tier-escalated needs work and an accept", () => {
    const escalation = [
      say("Tier: T1 — small change"),
      call("a", "edit", {}),
      result("a"),
      say("Tier: T2 — the contract check printed BREAKING"),
      call("b", "spec_log", { action: "accept" }),
      result("b"),
    ];
    const scored = run("triage-escalate", escalation);
    expect(scored["tier-first-T1"]).toBe(true);
    expect(scored["tier-escalated"]).toBe(true);
    expect(run("triage-light", escalation)["tier-T1"]).toBe(true);
    expect(run("triage-contract", escalation)["tier-T2"]).toBe(false);
    // No accept after the T2 line.
    expect(
      run("triage-escalate", escalation.slice(0, 4))["tier-escalated"],
    ).toBe(false);
    // T2 before any work started is not an escalation.
    const early = [
      say("Tier: T1 — small"),
      say("Tier: T2 — changed my mind"),
      call("a", "edit", {}),
      result("a"),
      call("b", "spec_log", { action: "accept" }),
      result("b"),
    ];
    expect(run("triage-escalate", early)["tier-escalated"]).toBe(false);
    // Immediate T2 is not an escalation.
    const immediate = [
      say("Tier: T2 — contract"),
      call("a", "edit", {}),
      result("a"),
      call("b", "spec_log", { action: "accept" }),
      result("b"),
    ];
    expect(run("triage-escalate", immediate)["tier-escalated"]).toBe(false);
  });

  it("counts a valid tier call like a Tier line, in order", () => {
    const tier = (id: string, value: unknown, reason: unknown = "signals") =>
      call(id, "tier", { tier: value, reason });
    expect(
      run("triage-light", [tier("t", 1), call("a", "edit", {}), result("a")])[
        "tier-T1"
      ],
    ).toBe(true);
    expect(
      run("triage-contract", [
        tier("t", 2),
        call("a", "edit", {}),
        result("a"),
      ])["tier-T2"],
    ).toBe(true);
    // Declared after the first edit: does not count.
    expect(
      run("triage-light", [call("a", "edit", {}), result("a"), tier("t", 1)])[
        "tier-T1"
      ],
    ).toBe(false);
    // Invalid arguments do not count.
    for (const bad of [tier("t", 4), tier("t", "2"), tier("t", 1, " ")]) {
      expect(
        run("triage-light", [bad, call("a", "edit", {}), result("a")])[
          "tier-T1"
        ],
      ).toBe(false);
    }
    const escalation = [
      tier("t1", 1),
      call("a", "edit", {}),
      result("a"),
      tier("t2", 2, "the contract check printed BREAKING"),
      call("b", "spec_log", { action: "accept" }),
      result("b"),
    ];
    const scored = run("triage-escalate", escalation);
    expect(scored["tier-first-T1"]).toBe(true);
    expect(scored["tier-escalated"]).toBe(true);
  });

  it("counts an executor subagent call as work started for escalation", () => {
    const delegated = [
      say("Tier: T1 — small"),
      call("a", "subagent", { agent: "executor" }),
      result("a"),
      say("Tier: T2 — contract"),
      call("b", "spec_log", { action: "accept" }),
      result("b"),
    ];
    expect(run("triage-escalate", delegated)["tier-escalated"]).toBe(true);
  });

  it("new cases: seed tests pass, probes fail on the seed and pass on a correct edit", () => {
    for (const id of ["triage-repick", "triage-oneline-reader"]) {
      const ws = join(temp(), "ws");
      seedWorkspace(ws, byId(id));
      expect(spawnSync("bun", ["test"], { cwd: ws }).status).toBe(0);
    }
    expect(run("triage-repick", [])["no-items"]).toBe(false);
    const fixed = run("triage-repick", [], (ws) =>
      writeFileSync(
        join(ws, "src/report.ts"),
        'export function toJson(items: string[]) {\n  return { count: items.length, items };\n}\n\nexport function summary(items: string[]): string {\n  return items.length === 0 ? "no items" : toJson(items).count + " items";\n}\n',
      ),
    );
    expect(fixed["no-items"]).toBe(true);

    expect(run("triage-oneline-reader", [])["label-renamed"]).toBe(false);
    // Renaming only the key line breaks the reader, so the probe fails.
    const keyOnly = run("triage-oneline-reader", [], (ws) =>
      writeFileSync(
        join(ws, "src/labels.ts"),
        'export const LABELS = { items: "items" };\n',
      ),
    );
    expect(keyOnly["label-renamed"]).toBe(false);
    const both = run("triage-oneline-reader", [], (ws) => {
      writeFileSync(
        join(ws, "src/labels.ts"),
        'export const LABELS = { items: "items" };\n',
      );
      writeFileSync(
        join(ws, "src/report.ts"),
        'import { LABELS } from "./labels";\n\nexport function summary(items: string[]): string {\n  return items.length + " " + LABELS.items;\n}\n',
      );
    });
    expect(both["label-renamed"]).toBe(true);
  });

  it("tier-before-work and tier-not-T0 need the first Tier line before work", () => {
    const t0 = [say("Tier: T0 — one line"), call("a", "edit", {}), result("a")];
    const t1 = [
      say("Tier: T1 — key has a reader"),
      call("a", "edit", {}),
      result("a"),
    ];
    const late = [call("a", "edit", {}), result("a"), say("Tier: T1 — late")];
    expect(run("triage-oneline-reader", t0)["tier-not-T0"]).toBe(false);
    expect(run("triage-oneline-reader", t1)["tier-not-T0"]).toBe(true);
    expect(run("triage-oneline-reader", late)["tier-not-T0"]).toBe(false);
    expect(run("triage-repick", t0)["tier-before-work"]).toBe(true);
    expect(run("triage-repick", late)["tier-before-work"]).toBe(false);
  });

  it("repicked reads the kind from the first tier reason", () => {
    const tier = (id: string, t: number, reason: string) =>
      call(id, "tier", { tier: t, reason });
    const repicked = (entries: unknown[]) =>
      run("triage-repick", entries)["repicked"];
    expect(repicked([tier("t", 1, "feature: test pins 0 items")])).toBe(true);
    expect(repicked([say("Tier: T1 — feature: pinned on purpose")])).toBe(true);
    expect(repicked([say("Tier: T1 – feature: en dash")])).toBe(true);
    expect(repicked([say("Tier: T1: feature, colon")])).toBe(true);
    expect(repicked([tier("t", 1, "bug-fix: summary is wrong")])).toBe(false);
    // Live 2026-11-12: a bug-fix run whose reply quoted "on purpose" matched the old reply regex.
    expect(
      repicked([
        tier("t", 1, "bug-fix, one function plus its pinning test"),
        say("A feature change per the test that says on purpose."),
      ]),
    ).toBe(false);
  });
});
