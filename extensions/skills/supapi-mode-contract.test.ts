import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";

const root = join(import.meta.dir, "..", "..");
const hubDir = join(root, "skills", "supapi-mode");
const playbookDir = join(hubDir, "playbooks");
const playbookRow = /^\| `([a-z-]+)` \|/gmu;
const PLAYBOOKS = [
  "bug-fix",
  "correct",
  "execute",
  "feature",
  "fix-review-findings",
  "improve-codebase-architecture",
  "investigation",
  "opening-a-pr",
  "prototype",
  "refactoring",
  "triage",
  "ui-polish",
];

function read(path: string): string {
  return readFileSync(join(root, path), "utf8");
}

describe("supapi-mode hub contract (not model adherence)", () => {
  it("loads as one skill; playbooks are not separate skills", () => {
    const loaded = loadSkillsFromDir({
      dir: join(root, "skills"),
      source: "test",
    });
    const names = loaded.skills.map((skill) => skill.name);
    expect(names).toContain("supapi-mode");
    expect(names).toContain("figure-it-out");
    expect(names).toContain("codebase-design");
    expect(
      loaded.skills.filter((skill) => skill.filePath.startsWith(playbookDir)),
    ).toEqual([]);
  });

  it("routes through triage to exactly the playbook files that exist", () => {
    const hub = read("skills/supapi-mode/SKILL.md");
    expect(hub).toContain(
      "Read `playbooks/triage.md` next to this file and follow it.",
    );
    expect(Array.from(hub.matchAll(playbookRow))).toEqual([]);
    const triage = read("skills/supapi-mode/playbooks/triage.md");
    const routed = Array.from(
      triage.matchAll(/^ {3}\| `([a-z-]+)` \|/gmu),
      ([, name]) => name,
    );
    const files = readdirSync(playbookDir)
      .filter((file) => file.endsWith(".md"))
      .map((file) => file.replace(/\.md$/u, ""));
    expect(routed.toSorted()).toEqual(
      PLAYBOOKS.filter((name) => name !== "triage"),
    );
    expect(files.toSorted()).toEqual(PLAYBOOKS);
  });

  it("triage orders bypass, kind, learn, size, tier call, dispatch, escalate", () => {
    const triage = read("skills/supapi-mode/playbooks/triage.md");
    const steps = [
      "1. Restate the underlying issue in plain words, in one line that starts with `Issue: `.",
      "2. Explicit commands skip triage",
      "3. Pick the first kind below",
      "4. Learn before you size",
      "5. Size the job.",
      "6. Before the first edit, call the `tier` tool with the tier and the hard trigger or soft signals that set it.",
      "Call it right after sizing, before any tool call that writes, including a Spec",
      "a tier declared after work started does not count",
      "7. Dispatch:",
      "Confirm before T2 or T3 work: show the `Issue:` line and confirm it with one `ask`",
      "8. Escalate when a T1 run hits a hard trigger.",
      "call the `tier` tool again with tier 2 and the trigger",
      "**Reply:** for a build kind, start with a `Tier: T<n> — <reason>` line for each `tier` call you made",
    ].map((step) => triage.indexOf(step));
    for (const [index, position] of steps.entries()) {
      expect(position).toBeGreaterThan(index ? (steps[index - 1] ?? -1) : 0);
    }
    for (const rule of [
      "which can differ from the literal request or the thread it came from",
      "On a correction, restate, then re-pick the kind and re-size from step 3.",
      "Skip the `ask` when the user said not to ask or no live user is present, and pass that reason as `skipConfirm` on the `tier` call.",
      "When you skip it, or the `ask` returns cancelled, proceed on the stated line and say it was not confirmed.",
      "A step 8 escalation does not ask again.",
      "T0 and T1 state the line and keep going.",
      "except `execute`, which is always Spec-backed: call the `tier` tool with tier 2 and reason `execute` first",
      "If what you learned contradicts the kind, re-pick it from the table; a non-build kind then opens its Playbook as in step 3.",
      "| `feature` | New or changed behavior, including a change to behavior that tests or docs pin as intended, whatever the user calls it. |",
      "Start the reason with the kind, such as `feature:`.",
      "When the request names a typo or one local line, read that line and search for its other uses; if nothing else reads it, size it T0 and skip the rest of this step.",
      "it counts as the chosen Playbook's learning step, including bug-fix step 2's code reading and investigation step 2's search; do not repeat it",
      "`/execute`, `/pr`, `/correct`, `/review-fix`, and `/improve-codebase-architecture` open their Playbook directly. `/diagnose` opens `bug-fix` in diagnosis-only mode: first call the `tier` tool with tier 1 and reason `bug-fix: /diagnose`.",
      "**T2 or higher:** a one-way door",
      "a change to a public API, file format, or output that code outside this repository reads",
      "the user asks for a Spec, proof of a design or a change, or `/execute`",
      "A request to diagnose a failure sizes T1 unless another trigger applies.",
      "two or more subsystems that `CONTEXT-MAP.md` lists separately",
      "**T3:** the work runs unattended or across sessions",
      "three or more user-visible outcomes, four or more units, an area with no tests or docs, or a fix that already failed once",
      "**T0** only for a typo, one local line, or a lookup",
      "**T0:** work directly.",
      "**T1:** follow the kind Playbook. Its build steps follow the Unit loop",
      "**T2:** run the kind Playbook's design steps (feature 1–3, bug-fix 1–2, refactoring 1–2), then follow the `execute` Playbook from step 1 with the plan as `/execute <plan text>`",
      "a bug-fix repro becomes a Done Criterion and a `(baseline)` lane; a refactoring pin becomes a Done Criterion",
      "**T3:** load the `figure-it-out` skill.",
      "The Spec names the edits made so far in its Execution Scope and Plan",
      "No `(baseline)` lane covers behavior those edits already changed",
      "Never lower a tier on your own",
    ]) {
      expect(triage).toContain(rule);
    }
    expect(read("skills/supapi-mode/SKILL.md")).toContain(
      "Right after sizing, call the `tier` tool, before any tool call that writes.",
    );
  });

  it("falls back to figure-it-out and keeps trivial work direct", () => {
    const triage = read("skills/supapi-mode/playbooks/triage.md");
    expect(triage).toContain("**T3:** load the `figure-it-out` skill.");
    expect(triage).toContain("**T0:** work directly.");
    const figure = read("skills/figure-it-out/SKILL.md");
    const [, frontmatter = "", body = ""] = figure.split("---");
    const opening =
      body
        .split("\n\n")
        .map((part) => part.trim())
        .find((part) => part && !part.startsWith("#")) ?? "";
    for (const part of [frontmatter, opening]) {
      expect(part).toContain("tier T3");
      expect(part).toContain("unattended or across sessions");
      expect(part).toContain("no Playbook fits");
    }
    expect(existsSync(join(root, "skills", "figure-it-out", "SKILL.md"))).toBe(
      true,
    );
  });

  it("delegates strict diagnosis and refactoring to their canonical skills", () => {
    const bugFix = read("skills/supapi-mode/playbooks/bug-fix.md");
    for (const phrase of [
      "load the `diagnose` skill",
      "cause stays unclear or disputed",
      "/diagnose",
      "a request to diagnose a failure or prove its root cause",
      "If the user asked only why it fails, and did not ask for a fix, stop here",
      "temporary probes after the consent ask",
      "counts as the explicit diagnosis-and-fix request",
      "steps 6–7 still run",
    ]) {
      expect(bugFix).toContain(phrase);
    }
    // Regression: bug-fix used to stop and offer /diagnose instead of
    // escalating into the skill itself.
    expect(bugFix).not.toContain("offer `/diagnose`");
    expect(read("skills/supapi-mode/playbooks/refactoring.md")).toContain(
      "load the `simplify` skill and follow it as canonical",
    );
  });

  it("keeps investigation and failure triggers disjoint", () => {
    const triage = read("skills/supapi-mode/playbooks/triage.md");
    const trigger = (name: string) =>
      triage
        .split("\n")
        .find((line) => line.trimStart().startsWith(`| \`${name}\` |`)) ?? "";
    expect(trigger("investigation")).toContain("no failing behavior");
    expect(trigger("investigation")).toContain(
      "A question about why something fails is not an investigation.",
    );
    expect(trigger("diagnose")).toBe("");
    expect(trigger("bug-fix")).toContain(
      "a request to diagnose a failure or prove its root cause",
    );
    // Plain survey requests route here too, so the row sits above
    // `investigation`: triage picks the first kind whose trigger fits.
    const architecture = trigger("improve-codebase-architecture");
    expect(architecture).not.toContain("Explicit only");
    expect(architecture).toContain("a request to survey the codebase");
    expect(triage.indexOf("| `improve-codebase-architecture` |")).toBeLessThan(
      triage.indexOf("| `investigation` |"),
    );
  });

  it("ends bug-fix and feature replies with a showing-me visual of the change", () => {
    for (const name of ["bug-fix", "feature"]) {
      const reply =
        read(`skills/supapi-mode/playbooks/${name}.md`)
          .split("\n")
          .find((line) => line.startsWith("**Reply:**")) ?? "";
      expect(reply).toContain(
        "End with one visual of what you changed: apply the `showing-me` skill to the diff",
      );
    }
    expect(read("skills/showing-me/SKILL.md")).toContain(
      "or when a Playbook or skill step calls it",
    );
  });

  it("sizes how-it-works questions and reuses that step from other Playbooks", () => {
    const playbook = (name: string) =>
      readFileSync(
        join(root, "skills", "supapi-mode", "playbooks", `${name}.md`),
        "utf8",
      );
    const investigation = playbook("investigation");
    expect(investigation).toContain("size it first");
    expect(investigation).toContain("gets 2–4 `explorer` children in parallel");
    expect(investigation).toContain(
      "open every cited location before you report it",
    );
    expect(investigation).toContain("When in doubt, stay in the main session.");
    expect(investigation).toContain(
      "state the size and the reason in one line before you read",
    );
    for (const name of ["bug-fix", "feature", "refactoring"]) {
      expect(playbook(name)).toContain(
        "sized as in the `investigation` Playbook step 2",
      );
    }
  });

  it("runs an independent review before the PR step in build Playbooks", () => {
    const hub = read("skills/supapi-mode/SKILL.md");
    const simplify = hub.indexOf(
      "run the `simplify` skill on the changed files",
    );
    const review = hub.indexOf("the `review-orchestration` skill on the diff");
    expect(hub).toContain("**Review gate:**");
    expect(simplify).toBeGreaterThan(0);
    expect(simplify).toBeLessThan(review);
    expect(hub).toContain("for every non-trivial diff");
    expect(hub).toContain("say why you skipped it");
    expect(hub).toContain(
      "through steps 1–7 of the `fix-review-findings` Playbook in gate mode",
    );
    expect(hub).toContain(
      "fix what you are sure about and list the rest for the user to review",
    );
    const fix = read("skills/supapi-mode/playbooks/fix-review-findings.md");
    expect(fix).toContain("**Gate mode**");
    expect(fix).toContain("`For your review`");
    expect(fix).toContain("Do not call `ask` in gate mode");
    for (const name of ["bug-fix", "feature", "refactoring"]) {
      const text = read(`skills/supapi-mode/playbooks/${name}.md`);
      const gate = text.indexOf(
        "Run the review gate from the `supapi-mode` Shared rules",
      );
      expect(gate).toBeGreaterThan(0);
      expect(gate).toBeLessThan(
        text.indexOf("run the `opening-a-pr` Playbook"),
      );
      // One owner: the gate text lives only in the hub.
      expect(text).not.toContain(
        "the `review-orchestration` skill on the diff",
      );
    }
    const execute = read("skills/supapi-mode/playbooks/execute.md");
    const finish = execute.slice(execute.indexOf("## 7. Finish"));
    const gate = finish.indexOf(
      "Run the review gate from the `supapi-mode` Shared rules",
    );
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(
      finish.indexOf("Run the check command from the verify map"),
    );
  });

  it("is reached from the always-on core prompt pointer", () => {
    const routing = read("extensions/core-prompt/prompt.md")
      .split("<routing>")[1]
      ?.split("</routing>")[0];
    expect(routing).toContain(
      "load the `supapi-mode` skill and follow the Playbook it matches",
    );
    expect(routing).toContain("Trivial edits and lookups stay direct.");
  });

  it("isolates parallel writers in worktrees instead of a shared checkout", () => {
    const principle = read(
      "rules/principles/separate-before-serializing-shared-state.md",
    );
    expect(principle).toContain(".pi/worktrees/<slug>");
    expect(principle).toContain("git worktree prune");
    expect(principle).toContain(
      "Do not use `git worktree remove`; it deletes permanently.",
    );
    for (const file of [
      "skills/figure-it-out/SKILL.md",
      "skills/supapi-mode/SKILL.md",
    ]) {
      expect(read(file)).toContain(
        "`separate-before-serializing-shared-state`",
      );
    }
  });

  it("keeps one Unit loop in the hub", () => {
    const hub = read("skills/supapi-mode/SKILL.md");
    const loop = hub.slice(
      hub.indexOf("- **Unit loop:**"),
      hub.indexOf("- **Review gate:**"),
    );
    expect(loop.length).toBeGreaterThan(0);
    for (const phrase of [
      "riskiest unknown first",
      "own worktree",
      "a child's report is a claim",
      "two repair attempts",
      "blast-radius",
    ]) {
      expect(loop).toContain(phrase);
    }
    for (const name of ["feature", "refactoring", "execute"]) {
      expect(read(`skills/supapi-mode/playbooks/${name}.md`)).toContain(
        "Unit loop",
      );
    }
  });

  it("scopes unattended pushes to the run's own branch", () => {
    const execute = read("skills/supapi-mode/playbooks/execute.md");
    expect(execute).toContain("`agent/<slug>`");
    expect(execute).toContain("`--force-with-lease=agent/<slug>:<sha>`");
    expect(execute).toContain("a push you did not make");
    expect(read("skills/figure-it-out/SKILL.md")).toContain(
      "the execute Playbook's push scope",
    );
  });

  it("orders the improve-codebase-architecture Playbook and keeps it read-only", () => {
    const playbook = read(
      "skills/supapi-mode/playbooks/improve-codebase-architecture.md",
    );
    const steps = [
      "Never edit repository code",
      "Load the `codebase-design` skill first.",
      "1. Load context. Read `CONTEXT.md`, the `CONTEXT-MAP.md` entries for the area, and the ADRs in `docs/adr/`",
      "2. Scope before you scan (YAGNI).",
      "`git log --oneline --name-only`",
      "3. Explore, sized as in the `investigation` Playbook step 2.",
      "stays in the main session",
      'blocking `subagent({agent: "explorer", task})` calls',
      "4. Apply the deletion test",
      "5. Write the report per `../references/architecture-html-report.md`",
      "`$TMPDIR/architecture-review-<timestamp>.html`",
      "`contradicts ADR-NNNN, but worth reopening because …`",
      '6. Do not propose Interfaces yet. Show a short ranked summary in chat (name, strength, one line each), then ask with `ask`: "Which of these would you like to explore?"',
      "7. When the user picks a candidate, load the `grilling` and `domain-modeling` skills",
      "8. Persist decisions as they crystallize through the `context-docs` skill",
      "offer an ADR",
      "9. To explore alternative Interfaces for the deepened Module, follow design-it-twice in the `codebase-design` skill.",
      "10. Stop at an implementation plan",
      "Do not implement;",
    ].map((step) => playbook.indexOf(step));
    for (const [index, position] of steps.entries()) {
      expect(position).toBeGreaterThan(-1);
      if (index > 0) {
        expect(position).toBeGreaterThan(steps[index - 1] ?? -1);
      }
    }
    expect(
      existsSync(join(hubDir, "references", "architecture-html-report.md")),
    ).toBe(true);
    const alias = read("prompts/improve-codebase-architecture.md");
    expect(alias).toContain(
      "Use the `improve-codebase-architecture` Playbook as canonical",
    );
    expect(alias).toContain("playbooks/improve-codebase-architecture.md");
    expect(read("skills/codebase-design/DESIGN-IT-TWICE.md")).toContain(
      'subagent({agent: "explorer", task})',
    );
  });

  it("routes UI work through the ui-skills reference and a read-only ui-polish survey", () => {
    const reference = "../references/ui-skills.md";
    expect(existsSync(join(hubDir, "references", "ui-skills.md"))).toBe(true);
    for (const name of ["feature", "bug-fix", "ui-polish"]) {
      expect(read(`skills/supapi-mode/playbooks/${name}.md`)).toContain(
        reference,
      );
    }
    expect(read("skills/supapi-mode/playbooks/correct.md")).toContain(
      "`DESIGN.md`",
    );
    const polish = read("skills/supapi-mode/playbooks/ui-polish.md");
    const steps = [
      "Never edit repository code here",
      "1. Scope it.",
      "2. Subtract first, with `remove-animations`",
      "3. Survey the rest, sized as in the `investigation` Playbook step 2.",
      "4. Merge the findings into one ranked table",
      "5. Ask the user which rows to take",
      "6. Stop at a plan",
      "call the `tier` tool with tier 2 and reason `execute` first",
      "run the `execute` Playbook",
    ].map((step) => polish.indexOf(step));
    expect(polish).toContain("`$TMPDIR/ui-polish/`");
    expect(polish).not.toContain("report mode");
    for (const [index, position] of steps.entries()) {
      expect(position).toBeGreaterThan(-1);
      if (index > 0) {
        expect(position).toBeGreaterThan(steps[index - 1] ?? -1);
      }
    }
    const triage = read("skills/supapi-mode/playbooks/triage.md");
    expect(triage.indexOf("| `ui-polish` |")).toBeLessThan(
      triage.indexOf("| `investigation` |"),
    );
  });

  it("routes UI prior-art research to the installed ui-research skill in the main session", () => {
    const reference = read("skills/supapi-mode/references/ui-skills.md");
    expect(reference).toContain(
      "`ui-research` before the `prototype` Playbook",
    );
    expect(reference).toContain("prior art");
    expect(reference).toContain("`$TMPDIR/ui-research/`");
    const investigation = read("skills/supapi-mode/playbooks/investigation.md");
    expect(investigation).toContain("../references/ui-skills.md");
    expect(investigation).toContain(
      "load the `ui-research` skill in the main session",
    );
  });
});
