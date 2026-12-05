import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dir, "..", "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

// Agent-loaded text: credit lines here only spend context.
const AGENT_DIRS = ["skills", "rules", "agents", "prompts"];
const AGENT_FILES = ["AGENTS.global.md", "extensions/core-prompt/prompt.md"];
// Vendored reference bodies keep upstream text verbatim.
const VENDORED = [
  "skills/composition-patterns/",
  "skills/react-best-practices/",
  "skills/react-native-skills/",
  "skills/react-view-transitions/",
];
const CREDIT =
  /^## Attribution|^(?:origin|provenance|license|author):|MIT-licensed|Adapted (?:for Pi )?from|inspired by \[/imu;

function markdownFiles(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(join(root, path)).isDirectory()) {
      return markdownFiles(path);
    }
    return path.endsWith(".md") ? [path] : [];
  });
}

describe("credits contract (placement, not license review)", () => {
  it("keeps credit lines out of agent-loaded text", () => {
    const offenders = [...AGENT_DIRS.flatMap(markdownFiles), ...AGENT_FILES]
      .filter((path) => !VENDORED.some((dir) => path.startsWith(dir)))
      .filter((path) => CREDIT.test(read(path)))
      .map((path) => relative(root, join(root, path)));
    expect(offenders).toEqual([]);
  });

  it("records upstream credits and retained notices in CREDITS.md", () => {
    const credits = read("CREDITS.md");
    for (const text of [
      "Lauren Tan",
      "Matt Pocock",
      "caldoai `prune-tests` skill",
      "rules/principles/LICENSE.upstream",
      "skills/prune-tests/LICENSE.upstream",
    ]) {
      expect(credits).toContain(text);
    }
    expect(read("rules/principles/LICENSE.upstream")).toContain(
      "Copyright (c) 2026 Lauren Tan",
    );
    expect(read("skills/prune-tests/LICENSE.upstream")).toContain(
      "Copyright (c) 2026 Maze",
    );
  });
});
