import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { buildResearchCommandMessage } from "./index";

function readExplorerRole(): string {
  return readFileSync(join(process.cwd(), "agents", "explorer.md"), "utf8");
}

describe("research output ownership contract", () => {
  it("dispatches the read-only explorer on the research model", () => {
    const role = readExplorerRole();
    const command = buildResearchCommandMessage("compare Bun and Node");

    expect(command).toContain(
      'subagent({agent: "explorer", model: "claude-code/claude-opus-5-5", task})',
    );
    expect(command).toContain("exactly one blocking subagent call");
    const tools = role.match(/^tools: (.+)$/m)?.[1] ?? "";
    for (const tool of ["web_search", "fetch_content", "get_search_content"]) {
      expect(tools).toContain(tool);
    }
    expect(tools).not.toMatch(/\b(write|edit)\b/);
    expect(command).toContain("Research request: compare Bun and Node");
  });

  it("returns the brief by default and lets only main write requested files", () => {
    const command = buildResearchCommandMessage(
      "compare Bun and Node and write the report to docs/research/runtimes.md",
    );

    expect(command).toContain("Children never write files.");
    expect(command).toContain(
      "By default, request the research brief in the child report without assigning an output file.",
    );
    expect(command).toContain(
      "main writes the returned brief to exactly the requested path",
    );
    expect(command).toContain(
      "write each brief to its own distinct requested path",
    );
    expect(command).not.toContain("default output path");
  });

  it("carries the brief format and evidence rules in the child task", () => {
    const command = buildResearchCommandMessage("verify runtime support");

    for (const heading of [
      "# Research: [topic]",
      "## Summary",
      "## Findings",
      "## Sources",
      "## Gaps",
    ]) {
      expect(command).toContain(heading);
    }
    for (const rule of [
      "do not guess",
      "cite factual claims",
      "prefer primary or official sources",
      "separate verified facts from inference",
      "surface open uncertainties",
    ]) {
      expect(command).toContain(rule);
    }
  });
});

describe("research unavailable delegation contract", () => {
  it("falls back to main only when the delegation tool is unavailable", () => {
    const command = buildResearchCommandMessage("verify runtime support");

    expect(command).toContain(
      "Do not perform the research directly in the main session unless the delegation tool itself is genuinely unavailable.",
    );
    expect(command).toContain(
      "If the delegation tool itself is genuinely unavailable, explicitly disclose that and conduct the requested research in the main session.",
    );
  });

  it("fails closed on named-role launch failures", () => {
    const command = buildResearchCommandMessage("verify runtime support");

    expect(command).toContain(
      "Failure to launch the named explorer role is not tool unavailability",
    );
    for (const failure of [
      "unknown, malformed, untrusted, or blocked role",
      "missing role model authentication",
      "scope or resource restrictions",
    ]) {
      expect(command).toContain(failure);
    }
    expect(command).toContain(
      "report the exact blocker and do not fall back to main-session research.",
    );
    expect(command).toContain(
      "Do not bypass trust, substitute a generic or different role, silently change models, or invent results or file paths.",
    );
  });
});
