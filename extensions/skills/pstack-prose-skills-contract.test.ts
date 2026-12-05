import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const evalDesign = "skills/performance-optimization/references/eval-design.md";

describe("no-prose, reframe, and eval-design (wiring, not model adherence)", () => {
  it("no-prose enforces before it deletes and keeps safety rules", () => {
    const skill = read("skills/no-prose/SKILL.md");
    expect(skill).toContain(
      "Apply the `encode-lessons-in-structure` Principle",
    );
    expect(skill).toContain("Never leave the prose beside the check.");
    expect(skill).toContain("Keep operational, security, and safety rules");
    expect(skill).toContain("docs/context/enforced-rules.md");
    expect(skill).toContain("skills/supapi-mode/playbooks/correct.md");
  });

  it("no-prose runs live evals only with approval, designed per eval-design", () => {
    const skill = read("skills/no-prose/SKILL.md");
    expect(skill).toContain("need user approval of the run count");
    expect(skill).toContain(evalDesign);
    expect(existsSync(join(root, evalDesign))).toBe(true);
    expect(existsSync(join(root, "evals/paired-path"))).toBe(true);
  });

  it("eval-design is reachable from the perf skill and explain-the-number", () => {
    expect(read("skills/performance-optimization/SKILL.md")).toContain(
      "references/eval-design.md",
    );
    expect(read("rules/principles/explain-the-number.md")).toContain(
      evalDesign,
    );
    const design = read(evalDesign);
    for (const control of [
      "**Preregister.**",
      "**Pair with a control.**",
      "**Add a negative control**",
      "**Ablate multi-part edits.**",
      "**Checks before judges.**",
      "**Pilot the baseline once.**",
    ]) {
      expect(design).toContain(control);
    }
  });

  it("reframe is read-only, checks its links, and leaves CONTEXT.md to domain-modeling", () => {
    const skill = read("skills/reframe/SKILL.md");
    expect(skill).toContain("Keep this turn read-only.");
    expect(skill).toContain("Cut any citation you cannot confirm.");
    expect(skill).toContain("do not edit `CONTEXT.md` here");
  });

  for (const name of ["no-prose", "reframe"]) {
    it(`/${name} opens its skill and credits pstack`, () => {
      const alias = read(`prompts/${name}.md`);
      expect(alias).toContain(`Use the \`${name}\` skill as canonical`);
      expect(alias.split("\n").length).toBeLessThan(16);
      expect(read(`skills/${name}/SKILL.md`)).toContain(
        `Lauren Tan's MIT-licensed [pstack \`${name}\` skill]`,
      );
      expect(read("CONTEXT-MAP.md")).toContain(`skills/${name}/SKILL.md`);
      expect(read("README.md")).toContain(`prompts/${name}.md`);
    });
  }
});
