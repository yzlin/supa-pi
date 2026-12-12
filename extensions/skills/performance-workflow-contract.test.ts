import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const repositoryRoot = process.cwd();
const rulePath = join(repositoryRoot, "rules", "common", "performance.md");
const skillPath = join(
  repositoryRoot,
  "skills",
  "performance-optimization",
  "SKILL.md",
);

function readFile(path: string): string {
  return readFileSync(path, "utf8");
}

function occurrences(text: string, value: string): number {
  return text.split(value).length - 1;
}

describe("performance workflow ownership contract", () => {
  it("routes actual performance work through a real rule-relative link to the canonical skill", () => {
    const rule = readFile(rulePath);
    const skillLink = "../../skills/performance-optimization/SKILL.md";

    expect(rule).toContain("For actual performance work");
    expect(rule).toContain("MUST read and follow");
    expect(rule).toContain(`[Performance Optimization](${skillLink})`);

    const resolvedSkillPath = resolve(dirname(rulePath), skillLink);
    expect(resolvedSkillPath).toBe(skillPath);
    expect(existsSync(resolvedSkillPath)).toBe(true);
    expect(readFile(resolvedSkillPath)).toContain("# Performance Optimization");
  });

  it("keeps the seven-step method once, in order, in the skill and not in the common rule", () => {
    const rule = readFile(rulePath);
    const skill = readFile(skillPath);

    const steps = [
      "Measure",
      "Profile",
      "Identify",
      "Propose",
      "Fix",
      "Verify",
      "Guard",
    ] as const;
    const positions = steps.map((step, index) =>
      skill.indexOf(`\n${index + 1}. **${step}**:`),
    );
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual(positions.toSorted((a, b) => a - b));
    for (const step of steps) {
      const numberedStep = new RegExp(`^\\d+\\. \\*\\*${step}\\*\\*:`, "gm");
      expect(skill.match(numberedStep)?.length).toBe(1);
      expect(rule.match(numberedStep)).toBeNull();
    }

    expect(occurrences(skill, "## Workflow")).toBe(1);
  });

  it("ranks phases by profile and sets minor ones aside instead of optimizing them", () => {
    const skill = readFile(skillPath);

    expect(skill).toContain("share of the total");
    expect(skill).toContain(
      "A cause found by reading code is a hypothesis until a profile confirms it.",
    );
    expect(skill).toContain("Not worth it:");
  });

  it("requires an impact report and a no-break check for every proposal before any edit", () => {
    const skill = readFile(skillPath);

    expect(occurrences(skill, "## Impact Report")).toBe(1);
    for (const row of [
      "**Gain**",
      "**Cost**",
      "**Service load**",
      "**Existing behavior**",
      "**Data correctness**",
      "**Rollout**",
    ]) {
      expect(skill).toContain(row);
    }
    expect(skill).toContain("unknown — <why>");
    expect(skill).toContain("Stop and let the user pick");
    expect(skill).toContain("## Safe Measurement");
  });

  it("states the no-break policy in the common rule", () => {
    expect(readFile(rulePath)).toContain(
      "A proposed performance change MUST keep existing behavior.",
    );
  });

  it("keeps lookup tables in a linked reference, not the core skill", () => {
    const skill = readFile(skillPath);
    const referencePath = join(
      repositoryRoot,
      "skills",
      "performance-optimization",
      "references",
      "web-and-backend-reference.md",
    );

    expect(skill).toContain("`references/web-and-backend-reference.md`");
    const reference = readFile(referencePath);
    for (const heading of [
      "## Where to Measure First",
      "## Web Vitals Targets",
      "## Common Anti-Patterns",
      "## Performance Budgets",
    ]) {
      expect(reference).toContain(heading);
    }
  });

  it("routes speed and cost requests from triage to the skill", () => {
    const triage = readFile(
      join(repositoryRoot, "skills", "supapi-mode", "playbooks", "triage.md"),
    );

    expect(triage).toContain("load the `performance-optimization` skill");
  });

  it("limits investigation to actual performance work rather than routine bounded work", () => {
    const rule = readFile(rulePath);

    expect(rule).toContain("performance requirements");
    expect(rule).toContain("reported or suspected regression");
    expect(rule).toContain("measured bottleneck");
    expect(rule).toContain(
      "Routine work that is already bounded and has no concrete performance signal does not require a performance investigation.",
    );
  });

  it("preserves mandatory bounded checks, anti-speculation policy, and blocked-measurement review", () => {
    const rule = readFile(rulePath);

    expect(rule).toContain(
      "Measure before optimizing. Do not add complexity for speculative performance gains.",
    );
    expect(rule).toContain("## Mandatory Performance Checks");
    expect(rule).toContain(
      "For non-trivial features or suspected regressions, check for:",
    );
    expect(rule).toContain(
      "unbounded fetches, list endpoints, result sets, queues, or file reads",
    );
    expect(rule).toContain("## Review Standard");
    expect(rule).toContain(
      "If measurement is blocked, state what is missing and why the risk still matters.",
    );
  });
});

describe("benchmark checklist contract (wiring, not model adherence)", () => {
  const checklistPath = join(
    repositoryRoot,
    "skills",
    "performance-optimization",
    "references",
    "benchmark-checklist.md",
  );

  it("asks the seven questions in order and defines an inconclusive verdict", () => {
    const checklist = readFile(checklistPath);
    const questions = [
      "1. **Why not double?**",
      "2. **Was it tuned?**",
      "3. **Did it break limits?**",
      "4. **Did it error?**",
      "5. **Does it reproduce?**",
      "6. **Does it matter?**",
      "7. **Did it even happen?**",
    ].map((question) => checklist.indexOf(question));
    expect(questions.every((position) => position >= 0)).toBe(true);
    expect(questions).toEqual(questions.toSorted((a, b) => a - b));
    expect(checklist).toContain("Call it inconclusive when");
    expect(checklist).toContain("call the size of the effect a direction");
  });

  it("is reached from the perf Verify step and the explain-the-number Principle", () => {
    expect(readFile(skillPath)).toContain(
      "Before you report the number, run `references/benchmark-checklist.md`.",
    );
    expect(
      readFile(
        join(repositoryRoot, "rules", "principles", "explain-the-number.md"),
      ),
    ).toContain(
      "skills/performance-optimization/references/benchmark-checklist.md",
    );
  });
});
