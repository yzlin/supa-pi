import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function readRepositoryFile(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

const reviewAgents = ["agents/reviewer.md"];

describe("Plain report wiring contracts", () => {
  it("asks for short complete sentences in chat and progress", () => {
    const globalAgents = readRepositoryFile("AGENTS.global.md");

    expect(globalAgents).toContain(
      "chat replies and progress updates are short, in complete plain sentences",
    );
    expect(globalAgents).toContain(
      "Final reports after multi-step work follow `plain-report`",
    );
  });

  it("asks for a plan first and loads plain-report only for closing reports", () => {
    const corePrompt = readRepositoryFile("extensions/core-prompt/prompt.md");
    const output = corePrompt.split("<output>")[1]?.split("</output>")[0];

    expect(output).toContain(
      "Before you start, tell the user in a sentence or two what you plan to do.",
    );
    expect(output).toContain(
      "For a Final report (the reply that closes multi-step work), load and follow the `plain-report` skill; other replies stay short, in complete sentences.",
    );
  });

  it("preserves wait-what's project vocabulary fallback", () => {
    const prompt = readRepositoryFile("prompts/wait-what.md");

    expect(prompt).toContain("Plain report style via the `plain-report` skill");
    expect(prompt).toContain(
      "use the ubiquitous language from `CONTEXT.md` when that file is present",
    );
    expect(prompt).toContain(
      "If `CONTEXT.md` is not present, re-pitch without it.",
    );
    expect(prompt).not.toContain("ASD-STE100");
  });

  it("applies Plain report to grill decision summaries", () => {
    expect(readRepositoryFile("skills/grilling/SKILL.md")).toContain(
      "Write the pre-lock summary in Plain report style per the `plain-report` skill.",
    );
  });

  for (const path of reviewAgents) {
    it(`${path} applies Plain report to why/change prose`, () => {
      expect(readRepositoryFile(path)).toContain(
        "`why` and `change` prose in Plain report style per the `plain-report` skill.",
      );
    });
  }

  it("agents/review-verifier.md applies Plain report to trigger/why/change prose", () => {
    expect(readRepositoryFile("agents/review-verifier.md")).toContain(
      "Write `trigger`, `why`, and `change` prose in Plain report style per the `plain-report` skill.",
    );
  });
});
