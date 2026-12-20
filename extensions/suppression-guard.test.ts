import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import suppressionGuard, { getSuppressionMessage } from "./suppression-guard";

// Fixtures are joined from parts so this file never holds a literal
// suppression line; the live guard would otherwise refuse edits to it.
const TS_IGNORE = ["// @ts", "-ignore"].join("");
const ESLINT_NEXT = ["// eslint", "-disable-next-line no-console"].join("");
const OXLINT_NEXT = ["// oxlint", "-disable-next-line no-console"].join("");
const BIOME = ["// biome", "-ignore lint/style/noNonNullAssertion:"].join("");
const NOQA = ["import os  # no", "qa"].join("");
const AS_ANY = ["const x = y as", " any;"].join("");
const ALLOW = ["allow", "-suppression"].join("");
// Test skip and focus markers, joined from parts for the same reason.
const IT_SKIP = ["it.sk", "ip('adds', () => {"].join("");
const UNEXPLAINED_TEST_MARKERS = [
  IT_SKIP,
  ["test.on", "ly('adds', () => {"].join(""),
  ["describe.sk", "ip('cart', () => {"].join(""),
  ["x", "it('adds', () => {"].join(""),
  ["f", "describe('cart', () => {"].join(""),
  ["@pytest.mark.sk", "ip"].join(""),
  ["@pytest.mark.xf", "ail"].join(""),
  ["    pytest.sk", "ip()"].join(""),
  ["\tt.Skip", "Now()"].join(""),
  ["#[ign", "ore]"].join(""),
  ["@Disa", "bled"].join(""),
  ["@Ign", "ore"].join(""),
  ["throw XCT", "Skip()"].join(""),
  ["#[ign", 'ore = ""]'].join(""),
  ["#[ign", 'ore = "  "]'].join(""),
  ["@Ign", 'ore public void f() { run("x"); }'].join(""),
  ["\tt.Skip", 'Now(); t.Log("later")'].join(""),
];
const EXPLAINED_TEST_MARKERS = [
  ["@pytest.mark.sk", 'ip(reason="needs network")'].join(""),
  ["@pytest.mark.xf", 'ail(reason="bug 12")'].join(""),
  ["    pytest.sk", 'ip("no GPU")'].join(""),
  ["@unittest.sk", 'ip("flaky on CI")'].join(""),
  ["\tt.Sk", 'ip("needs docker")'].join(""),
  ["#[ign", 'ore = "slow"]'].join(""),
  ["@Disa", 'bled("JIRA-1")'].join(""),
  ["throw XCT", 'Skip("iOS 18 only")'].join(""),
];
const CONDITIONAL_TEST_MARKERS = [
  ["test.sk", "ipIf(isWindows)('adds', () => {"].join(""),
  ["@pytest.mark.sk", "ipif(sys.platform == 'win32')"].join(""),
  ["@unittest.sk", "ipUnless(HAS_GPU)"].join(""),
  ["try XCT", "SkipIf(isSim)"].join(""),
  "model.fit(x, y)",
  "const text = 'test only';",
  // Iterator calls and Playwright's conditional form are not test markers.
  ["let v: Vec<_> = it.sk", "ip(1).collect();"].join(""),
  ["stream.use { it.sk", "ip(16) }"].join(""),
  ["test.sk", "ip(browserName === 'firefox', 'no API');"].join(""),
  // The reason sits on the next line, where a one-line check cannot see it.
  ["@pytest.mark.sk", "ip("].join(""),
  ["test.sk", "ip(browserName === 'firefox', 'no API');"].join(""),
];

const noDisk = () => null;

type ToolCallHandler = (
  event: { toolName: string; input: Record<string, unknown> },
  ctx: { cwd: string },
) => { block: true; reason: string } | undefined;

const register = () => {
  let handler: ToolCallHandler | undefined;
  const registeredTools: unknown[] = [];
  const pi = {
    on(event: string, callback: ToolCallHandler) {
      if (event === "tool_call") {
        handler = callback;
      }
    },
    registerTool(tool: unknown) {
      registeredTools.push(tool);
    },
  } as unknown as ExtensionAPI;
  suppressionGuard(pi);
  expect(handler).toBeDefined();
  return { handler: handler!, registeredTools };
};

describe("suppression guard", () => {
  it("hooks tool_call without overriding edit or write", () => {
    expect(register().registeredTools).toEqual([]);
  });

  it("refuses a built-in edit that adds a suppression", () => {
    const message = getSuppressionMessage(
      "edit",
      {
        path: "src/a.ts",
        edits: [{ oldText: "foo();", newText: `${TS_IGNORE}\nfoo();` }],
      },
      noDisk,
    );
    expect(message).toContain("src/a.ts");
    expect(message).toContain(TS_IGNORE);
    expect(message).toContain(`${ALLOW}: <reason>`);
    expect(message).toContain("-- <reason>");
  });

  it("refuses the legacy single-edit shape", () => {
    expect(
      getSuppressionMessage(
        "edit",
        { path: "a.py", oldText: "import os", newText: NOQA },
        noDisk,
      ),
    ).toContain("a.py");
  });

  it("refuses a unified row-dialect edit that adds a suppression", () => {
    const text = `[src/a.ts]\n@INS.PRE 1\n+${AS_ANY}\n`;
    expect(getSuppressionMessage("edit", { text }, noDisk)).toContain(
      "src/a.ts",
    );
  });

  it("refuses a unified Codex patch that adds a suppression", () => {
    const text = [
      "*** Begin Patch",
      "*** Update File: src/b.ts",
      "@@",
      "-foo();",
      `+${ESLINT_NEXT}`,
      "+foo();",
      "*** End Patch",
    ].join("\n");
    expect(getSuppressionMessage("edit", { text }, noDisk)).toContain(
      "src/b.ts",
    );
  });

  it("refuses a write that adds a suppression to an existing file", () => {
    const message = getSuppressionMessage(
      "write",
      { path: "a.ts", content: `foo();\n${TS_IGNORE}\nbar();\n` },
      () => "foo();\nbar();\n",
    );
    expect(message).toContain(TS_IGNORE);
  });

  it("refuses a write that creates a file with a suppression", () => {
    expect(
      getSuppressionMessage(
        "write",
        { path: "new.ts", content: AS_ANY },
        noDisk,
      ),
    ).not.toBeNull();
  });

  it("allows a suppression that was already there", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [
            {
              oldText: `${TS_IGNORE}\nfoo();`,
              newText: `${TS_IGNORE}\nfoo(1);`,
            },
          ],
        },
        noDisk,
      ),
    ).toBeNull();
    expect(
      getSuppressionMessage(
        "write",
        { path: "a.ts", content: `${TS_IGNORE}\nbar();\n` },
        () => `${TS_IGNORE}\nfoo();\n`,
      ),
    ).toBeNull();
  });

  it("allows any suppression that states a reason with the override marker", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [
            {
              oldText: "foo();",
              newText: `${TS_IGNORE} ${ALLOW}: upstream types are wrong\nfoo();`,
            },
          ],
        },
        noDisk,
      ),
    ).toBeNull();
  });

  it("refuses an override marker with no reason", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [{ oldText: "x", newText: `${TS_IGNORE} ${ALLOW}:` }],
        },
        noDisk,
      ),
    ).not.toBeNull();
  });

  it("allows lint-disable lines with the linter's native -- reason", () => {
    for (const line of [ESLINT_NEXT, OXLINT_NEXT]) {
      expect(
        getSuppressionMessage(
          "edit",
          {
            path: "a.ts",
            edits: [{ oldText: "x", newText: `${line} -- CLI output` }],
          },
          noDisk,
        ),
      ).toBeNull();
    }
  });

  it("does not accept -- reason on non-lint suppressions", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [{ oldText: "x", newText: `${TS_IGNORE} -- because` }],
        },
        noDisk,
      ),
    ).not.toBeNull();
  });

  it("refuses a biome suppression with no reason after the rule", () => {
    expect(
      getSuppressionMessage(
        "edit",
        { path: "a.ts", edits: [{ oldText: "x", newText: BIOME }] },
        noDisk,
      ),
    ).not.toBeNull();
  });

  it("allows a biome suppression with Biome's own colon reason", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [{ oldText: "x", newText: `${BIOME} checked above` }],
        },
        noDisk,
      ),
    ).toBeNull();
  });

  it("allows an edit to a line that already holds a suppression", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [{ oldText: AS_ANY, newText: `${AS_ANY} // tweak` }],
        },
        noDisk,
      ),
    ).toBeNull();
  });

  it("refuses a second suppression added next to an existing one", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [{ oldText: AS_ANY, newText: `${AS_ANY}\n${AS_ANY}` }],
        },
        noDisk,
      ),
    ).not.toBeNull();
  });

  it("refuses type assertions to any in their common forms", () => {
    for (const line of [
      ["(y as", " any).foo();"].join(""),
      ["const z = y as", " any as Foo;"].join(""),
      ["f(y as", " any, 1);"].join(""),
      ["const z = y as", " any"].join(""),
    ]) {
      expect(
        getSuppressionMessage(
          "edit",
          { path: "a.ts", edits: [{ oldText: "x", newText: line }] },
          noDisk,
        ),
      ).not.toBeNull();
    }
  });

  it("ignores prose files", () => {
    for (const path of ["README.md", "docs/a.mdx", "notes.txt", "x.rst"]) {
      expect(
        getSuppressionMessage(
          "edit",
          { path, edits: [{ oldText: "x", newText: TS_IGNORE }] },
          noDisk,
        ),
      ).toBeNull();
    }
  });

  it("ignores words that only contain a pattern as a substring", () => {
    expect(
      getSuppressionMessage(
        "edit",
        {
          path: "a.ts",
          edits: [
            {
              oldText: "x",
              newText: [
                'const msg = "has any";',
                "const y = alias anything;",
                ["// treat it as", " any other row"].join(""),
              ].join("\n"),
            },
          ],
        },
        noDisk,
      ),
    ).toBeNull();
  });

  it("refuses test skip and focus markers without a reason", () => {
    for (const line of UNEXPLAINED_TEST_MARKERS) {
      expect(
        getSuppressionMessage(
          "edit",
          { path: "a.test.ts", edits: [{ oldText: "x", newText: line }] },
          noDisk,
        ),
      ).toContain(line.trim());
    }
  });

  it("allows test markers that state a reason", () => {
    for (const line of [
      ...EXPLAINED_TEST_MARKERS,
      `${IT_SKIP} // ${ALLOW}: waits on the payments sandbox`,
    ]) {
      expect(
        getSuppressionMessage(
          "edit",
          { path: "a_test.py", edits: [{ oldText: "x", newText: line }] },
          noDisk,
        ),
      ).toBeNull();
    }
  });

  it("allows conditional skips and look-alike words", () => {
    for (const line of CONDITIONAL_TEST_MARKERS) {
      expect(
        getSuppressionMessage(
          "edit",
          { path: "a.test.ts", edits: [{ oldText: "x", newText: line }] },
          noDisk,
        ),
      ).toBeNull();
    }
  });

  it("allows an edit to a test that is already skipped", () => {
    expect(
      getSuppressionMessage(
        "write",
        { path: "a.test.ts", content: `${IT_SKIP}\n  expect(1).toBe(1);\n` },
        () => `${IT_SKIP}\n  expect(1).toBe(2);\n`,
      ),
    ).toBeNull();
  });

  it("ignores other tools", () => {
    expect(
      getSuppressionMessage("bash", { command: `echo '${TS_IGNORE}'` }, noDisk),
    ).toBeNull();
  });

  it("passes its own source and test written whole as new files", () => {
    for (const name of ["suppression-guard.ts", "suppression-guard.test.ts"]) {
      const content = readFileSync(join(import.meta.dir, name), "utf8");
      expect(
        getSuppressionMessage("write", { path: name, content }, noDisk),
      ).toBeNull();
    }
  });

  it("blocks through the tool_call handler and reads the disk from cwd", () => {
    const { handler } = register();
    const blocked = handler(
      {
        toolName: "edit",
        input: { path: "a.ts", edits: [{ oldText: "x", newText: TS_IGNORE }] },
      },
      { cwd: "/nonexistent" },
    );
    expect(blocked?.block).toBe(true);
    expect(
      handler(
        { toolName: "edit", input: { path: "a.ts", edits: [] } },
        { cwd: "/nonexistent" },
      ),
    ).toBeUndefined();
  });
});
