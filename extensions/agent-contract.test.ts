import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function readRepoFile(...parts: string[]): string {
  return readFileSync(join(process.cwd(), ...parts), "utf8");
}

const lens = (name: string) =>
  readRepoFile("skills", "review-orchestration", "lenses", `${name}.md`);

describe("agent prompt contracts", () => {
  it("keeps the reviewer role generic, read-only, and lens-driven", () => {
    const reviewer = readRepoFile("agents", "reviewer.md");

    expect(reviewer).toMatch(/^tools: read, grep, find, ls, bash, codemode$/m);
    expect(reviewer).toContain("caveman: false");
    expect(reviewer).toContain("`Lens: <name> (<path>)`");
    expect(reviewer).toContain("set it to the lens name");
    expect(reviewer).toContain("humanReviewerCallouts");
  });

  it("keeps complexity and fail-fast findings concrete in the code lens", () => {
    const code = lens("code");

    expect(code).toContain(
      "For a complexity finding, use the existing `file`, `line`, `why`, and `change` fields",
    );
    expect(code).toContain("concrete unnecessary mechanism to cut");
    expect(code).toContain("replacement or explicitly `none`");
    expect(code).toContain(
      "evidence/verification that required contracts remain supported",
    );
    expect(code).toContain(
      "Do not add a replacement schema, create a complexity-only mode, score complexity by line count, or hide safety findings.",
    );
    expect(code).toContain("Default to fail-fast error handling.");
  });

  it("keeps each specialist lens's focus", () => {
    const security = lens("security");
    expect(security).toContain("For server-side URL fetches");
    expect(security).toContain("Treat all LLM/model output as untrusted.");
    expect(security).toContain("Security failures should fail closed.");

    const database = lens("database");
    expect(database).toContain("- RLS, permissions, and tenant isolation");
    expect(database).toContain(
      "- migration ordering, destructive operations, rollback, partial-failure, and backfill safety",
    );

    expect(lens("performance")).toContain("## Measure-first standard");

    const motion = lens("motion");
    expect(motion).toContain("**Should it animate:**");
    expect(motion).toContain("**Interruptibility:**");
    expect(motion).toContain("**Accessibility:**");
  });

  it("gives every code-review lens a callout list", () => {
    for (const name of [
      "code",
      "security",
      "database",
      "performance",
      "motion",
    ]) {
      const text = lens(name);
      expect(text).toContain("## Callouts");
      expect(text).toContain(
        "Otherwise use an empty `humanReviewerCallouts` array.",
      );
    }
  });
});
