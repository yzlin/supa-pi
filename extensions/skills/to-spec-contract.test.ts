import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  formatSkillsForPrompt,
  loadSkillsFromDir,
} from "@earendil-works/pi-coding-agent";

const root = join(import.meta.dir, "..", "..");
const skillDir = join(root, "skills", "to-spec");
const briefHeading = /^## (.+)$/gmu;

function readSkill(): string {
  return readFileSync(join(skillDir, "SKILL.md"), "utf8");
}

function expectInstructions(requirements: string[]): void {
  const skill = readSkill();
  for (const requirement of requirements) {
    expect(skill).toContain(requirement);
  }
}

describe("to-spec resource and instruction contract (not model adherence)", () => {
  it("loads an explicit wrapper that remains in the command packet's skill catalog", () => {
    const loaded = loadSkillsFromDir({ dir: skillDir, source: "test" });
    expect(loaded.diagnostics).toEqual([]);
    expect(loaded.skills).toHaveLength(1);
    expect(loaded.skills[0]).toMatchObject({
      name: "to-spec",
      filePath: join(skillDir, "SKILL.md"),
      disableModelInvocation: false,
    });
    expect(loaded.skills[0]?.description).toContain(
      "when the execute Playbook drafts a Spec",
    );
    expect(formatSkillsForPrompt(loaded.skills)).toContain("to-spec");
    expectInstructions([
      "Explicit /to-spec wrapper",
      "Use when the user invokes /to-spec or when the execute Playbook drafts a Spec",
      "persists the current conversation's locked plan as a Spec for /execute.",
      "`spec-log` Extension's `/to-spec` packet",
      "optional slug",
      "unaccepted Spec already exists",
    ]);
  });

  it("synthesizes without interview and asks only for an unknown verification seam", () => {
    expectInstructions([
      "Synthesize from the current conversation and codebase understanding",
      "Do not interview",
      "`CONTEXT.md` glossary vocabulary",
      "respect ADRs in the touched area",
      "Ask exactly one testing-seam question with the `ask` tool only when Verification would otherwise be a guess",
      "prefer existing, highest seams",
      "Do not invent unresolved decisions",
    ]);
  });

  it("defines a plain Markdown brief with ordered detection headings and optional seams", () => {
    const template = readSkill().split("```markdown\n")[1]?.split("```")[0];
    expect(template).toBeDefined();
    expect(template?.startsWith("# Execution Brief\n")).toBe(true);
    expect(
      Array.from(
        (template ?? "").matchAll(briefHeading),
        ([, heading]) => heading,
      ),
    ).toEqual([
      "Execution Scope",
      "User Stories",
      "Plan",
      "Done Criteria",
      "Live Lanes",
      "Verification",
      "Testing Seams",
      "Out of Scope",
    ]);
    expectInstructions([
      "plain Markdown, no frontmatter",
      "status lives in the Spec log",
      "`Testing Seams` is optional",
      "`Execution Scope`, `Plan`, `Done Criteria`, `Verification`, and `Out of Scope` are required; `spec_log` `lint` rejects a Spec without them",
      "literal workspace-relative paths where known",
      "`/execute` write scopes",
    ]);
  });

  it("requires minimal user stories and bidirectional done-criterion coverage before writing", () => {
    expectInstructions([
      "`Live Lanes` is required unless `User Stories` is the `N/A — internal: <reason>` line",
      "- Each row is `- LANE-n: <scenario> (DC-n)`",
      "indented `Drive:`",
      "`Artifact:`",
      "`Pass when:`",
      "the artifact directory `$TMPDIR/pi-verify/<slug>/`, outside the workspace",
      "Write at least one lane",
      "When the change alters existing behavior, add a `(baseline)` lane",
      "give it a `Baseline:` line",
      "Skip the baseline lane for a new feature",
    ]);
    expectInstructions([
      "When the change claims or risks a speed, size, or cost result, add a `(perf)` lane",
      "names the metric, the probe command, the run count, and the number that fails",
      "The verifier measures the base snapshot first, then the current tree",
      "Skip the perf lane otherwise. A `Perf:` line needs the `(perf)` tag",
      "run the `prototype` Playbook (`skills/supapi-mode/playbooks/prototype.md`) first",
      "Stop and report only for product or preference calls",
    ]);
    expectInstructions([
      "user- or caller-visible behavior changes",
      "US-1",
      "As a <actor>, I want <capability>, so that <benefit>",
      "one story per distinct actor+outcome, no padding",
      "exactly one line: `N/A — internal: <reason>`",
      "each story maps to at least one Done Criterion",
      "each Done Criterion ends with `(US-n)` citations or `(technical)`",
      "Fix gaps before writing",
    ]);
  });

  it("labels each Done Criteria row with a unique DC-n ID", () => {
    const template = readSkill().split("```markdown\n")[1]?.split("```")[0];
    expect(template).toContain(
      "- DC-1: <observable acceptance criterion> (US-1)",
    );
    expect(template).toContain(
      "- DC-2: <necessary technical criterion> (technical)",
    );
    expect(template).toContain(
      "  Evidence: <exact command or check that proves it>",
    );
    expectInstructions([
      "Each Done Criterion row is `- DC-n: <criterion> (US-n)` or `- DC-n: <criterion> (technical)`",
      "each unique",
      "indent continuation lines",
      "`spec_log` `lint` rejects a Spec with an unlabeled row, a repeated label, a row without an `Evidence:` line, or no rows",
    ]);
  });

  it("validates slug and refuses logged collisions while confirming unaccepted replacements", () => {
    expectInstructions([
      "given slug or derive a short kebab-case slug from the goal",
      "^[a-z0-9][a-z0-9-]*$",
      "at most 48 characters",
      "`status` is a reserved subcommand word, never a slug",
      "If `.pi/specs/<slug>.log.jsonl` has an `accepted` event, or cannot be read and parsed, refuse and suggest a new slug",
      "A log that is empty or has only `reviewed` events means the Spec was never accepted",
      "Extension itself refuses slugs whose Spec log has an `accepted` event or is corrupt",
      "If only `.pi/specs/<slug>.md` exists, ask with `ask` before overwriting",
      "Without confirmation, do not overwrite",
      "Recheck collisions before writing",
    ]);
  });

  it("limits writes to the Spec and hands off to explicit execute and status commands", () => {
    expectInstructions([
      "Write only `.pi/specs/<slug>.md`",
      "create the `.pi/specs/` directory",
      "local and git-ignored",
      "Never write or edit the Spec log or Snapshot refs",
      "`/to-spec` never edits a Spec after it is accepted",
      "changes go through `/execute`'s Spec revision, where `spec_log` `accept` shows the diff",
      "Print the path",
      "`/execute @.pi/specs/<slug>.md`",
      "a fresh session is fine",
      "`/to-spec status <slug>` shows progress as checkboxes",
      "before compaction when context is near its limit",
    ]);
  });

  it("starts execution only when the execute Playbook drafts the Spec", () => {
    expectInstructions([
      "Suggest the commands; do not start execution automatically",
      "Exception: when the execute Playbook drafts the Spec, do not stop after writing",
      "continue with that Playbook on the Spec",
      "Standalone `/to-spec` never starts execution",
    ]);
  });

  it("credits the MIT-licensed upstream ideas and states rejected parts", () => {
    expectInstructions([
      "Matt Pocock",
      "MIT-licensed",
      "https://github.com/mattpocock/skills/blob/main/skills/engineering/to-spec/SKILL.md",
      "no-interview synthesis, testing seams, glossary/ADR respect, and out of scope",
      "Rejected parts: issue-tracker publishing and triage labels, extensive story lists, and the no-file-path rule",
    ]);
  });
});
