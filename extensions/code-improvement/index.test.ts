import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import codeImprovementExtension, {
  buildScopedSimplifyCommandMessage,
  buildSimplifyCommandMessage,
} from "./index";

function createMockCtx(
  isIdle = true,
  options: {
    hasUI?: boolean;
    confirm?: boolean;
    select?: string;
    editor?: string;
  } = {},
) {
  const notifications: Array<{ message: string; level: string }> = [];
  const confirmations: Array<{ title: string; message?: string }> = [];

  return {
    notifications,
    confirmations,
    ctx: {
      hasUI: options.hasUI ?? false,
      isIdle: () => isIdle,
      ui: {
        notify(message: string, level: string) {
          notifications.push({ message, level });
        },
        confirm: (title: string, message?: string) => {
          confirmations.push({ title, message });
          return Promise.resolve(options.confirm ?? true);
        },
        select: async () => options.select,
        editor: async () => options.editor ?? "",
      },
    },
  };
}

function createMockPiRuntime(
  exec: (
    command: string,
    args: string[],
  ) =>
    | Promise<{
        stdout: string;
        stderr?: string;
        code: number;
      }>
    | {
        stdout: string;
        stderr?: string;
        code: number;
      } = () => ({ stdout: "", code: 0 }),
) {
  const commands = new Map<
    string,
    { handler: (args: string, ctx: unknown) => Promise<void> | void }
  >();
  const sentUserMessages: Array<{ content: string; options?: unknown }> = [];

  return {
    commands,
    sentUserMessages,
    pi: {
      exec,
      registerCommand(
        name: string,
        definition: {
          handler: (args: string, ctx: unknown) => Promise<void> | void;
        },
      ) {
        commands.set(name, definition);
      },
      sendUserMessage(content: string, options?: unknown) {
        sentUserMessages.push({ content, options });
      },
    },
  };
}

function getRegisteredCommand(
  commands: Map<
    string,
    { handler: (args: string, ctx: unknown) => Promise<void> | void }
  >,
  name: string,
) {
  const command = commands.get(name);

  expect(command).toBeDefined();

  return command;
}

function readRepoFile(...parts: string[]): string {
  return readFileSync(join(process.cwd(), ...parts), "utf8").trim();
}

function readPackageJson(): { pi: { extensions: string[] } } {
  return JSON.parse(readRepoFile("package.json"));
}

describe("code-improvement commands", () => {
  it("registers the code-improvement extension in package.json without the old simplify extension", () => {
    const packageJson = readPackageJson();

    expect(packageJson.pi.extensions).toContain(
      "./extensions/code-improvement",
    );
    expect(packageJson.pi.extensions).not.toContain("./extensions/simplify");
  });

  it("registers /simplify only", () => {
    const runtime = createMockPiRuntime();

    codeImprovementExtension(runtime.pi as never);

    expect([...runtime.commands.keys()]).toEqual(["simplify"]);
  });

  it("preserves /simplify default and focused prompt semantics", () => {
    expect(buildSimplifyCommandMessage("   ")).toBe(
      "Use the `simplify` skill behavior as canonical.\n\nSimplify invocation packet:\n- Scope: recent session\n- Focus instruction: Simplify the recent feature implementation or recently modified code in this session.",
    );
    expect(buildSimplifyCommandMessage("  focus here  ")).toBe(
      "Use the `simplify` skill behavior as canonical.\n\nSimplify invocation packet:\n- Scope: recent session\n- Focus instruction: focus here",
    );
  });

  it("keeps bare no-UI /simplify legacy recent-session fallback", async () => {
    const runtime = createMockPiRuntime();
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("", ctx as never);

    expect(runtime.sentUserMessages).toEqual([
      {
        content: buildSimplifyCommandMessage(""),
        options: undefined,
      },
    ]);
    expect(notifications).toEqual([]);
  });

  it("opens a selector for bare interactive /simplify", async () => {
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "status") {
        return { stdout: " M package.json\n", code: 0 };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx } = createMockCtx(true, { hasUI: true, select: "uncommitted" });

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("", ctx as never);

    expect(runtime.sentUserMessages[0]?.content).toContain("- package.json");
  });

  it("rejects freeform /simplify focus under strict grammar", async () => {
    const runtime = createMockPiRuntime();
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("focus here", ctx as never);

    expect(runtime.sentUserMessages).toEqual([]);
    expect(notifications[0]?.message).toContain("Usage: /simplify");
  });

  it("requires --yes for large no-UI /simplify scopes", async () => {
    const files = [
      "extensions/research/index.test.ts",
      "extensions/research/prompt.md",
      "extensions/research/index.ts",
      "extensions/btw/helper.test.ts",
      "extensions/btw/helper.ts",
      "extensions/btw/subagent.test.ts",
      "extensions/btw/index.ts",
      "extensions/btw/subagent.ts",
      "extensions/context/analyze.ts",
      "extensions/context/content.test.ts",
      "extensions/context/analyze.test.ts",
      "extensions/context/content-view.ts",
      "extensions/context/content.ts",
      "extensions/context/view.ts",
      "extensions/context/render-text.ts",
      "extensions/context/index.ts",
      "extensions/core-prompt/prompt.md",
      "extensions/core-prompt/index.ts",
      "extensions/goal/index.test.ts",
      "extensions/goal/index.ts",
      "extensions/init-deep/index.test.ts",
    ].join("\n");
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "diff") {
        return { stdout: files, code: 0 };
      }
      if (args[0] === "merge-base") {
        return { stdout: "base", code: 0 };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("branch main", ctx as never);

    expect(runtime.sentUserMessages).toEqual([]);
    expect(notifications).toContainEqual({
      message: "Large no-UI /simplify scopes require --yes",
      level: "error",
    });
  });

  it("queues scoped /simplify as a follow-up when busy and notifies", async () => {
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "status") {
        return { stdout: " M package.json\n?? ../unsafe.ts\n", code: 0 };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx, notifications } = createMockCtx(false);

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler(
      'uncommitted --extra "prefer smaller functions" --yes',
      ctx as never,
    );

    expect(runtime.sentUserMessages).toHaveLength(1);
    expect(runtime.sentUserMessages[0]?.options).toEqual({
      deliverAs: "followUp",
    });
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Use the `simplify` skill behavior as canonical.",
    );
    expect(runtime.sentUserMessages[0]?.content).toContain("- package.json");
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Unsupported changed files (1):\n- ../unsafe.ts",
    );
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Simplify invocation packet:",
    );
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Extra guidance: prefer smaller functions",
    );
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Before editing, re-resolve this scope and compare editable files only. Ignore lockfile drift. Stop if editable files changed. Stop if new unsupported non-lock files appeared",
    );
    expect(notifications).toContainEqual({
      message: "Queued /simplify as a follow-up",
      level: "info",
    });
  });

  it("states the scoped simplify three-section file contract", () => {
    const message = buildScopedSimplifyCommandMessage({
      targetLabel: "uncommitted changes",
      allowlist: ["package.json"],
      ignoredLockfiles: ["bun.lock"],
      unsupportedChangedFiles: ["image.png"],
    });

    expect(message).toContain("Editable files (1):\n- package.json");
    expect(message).toContain("Ignored lockfiles (read-only, 1):\n- bun.lock");
    expect(message).toContain("Unsupported changed files (1):\n- image.png");
    expect(message).toContain(
      "Use the `simplify` skill behavior as canonical.",
    );
    expect(message).toContain("Simplify invocation packet:");
  });

  it("filters scoped /simplify allowlists to safe existing text-like files", async () => {
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "status") {
        return {
          stdout: [
            " M README.md",
            " M package.json",
            " M missing.ts",
            " M bun.lock",
            " M node_modules/blocked.ts",
            " M themes/nightowl.json",
            " M ../unsafe.ts",
          ].join("\n"),
          code: 0,
        };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("uncommitted --yes", ctx as never);

    const content = runtime.sentUserMessages[0]?.content ?? "";
    expect(content).toContain("- README.md");
    expect(content).toContain("- package.json");
    expect(content).toContain("- themes/nightowl.json");
    expect(content).toContain("Ignored lockfiles (read-only, 1):\n- bun.lock");
    expect(content).toContain("Unsupported changed files (3):");
    expect(content).toContain("- missing.ts");
    expect(content).toContain("- node_modules/blocked.ts");
    expect(content).toContain("- ../unsafe.ts");
  });

  it("no-ops lockfile-only explicit folder simplify scope", async () => {
    const runtime = createMockPiRuntime();
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("folder bun.lock", ctx as never);

    expect(runtime.sentUserMessages).toEqual([]);
    expect(notifications).toContainEqual({
      message:
        "No editable files resolved for /simplify scope; ignored 1 lockfile(s).",
      level: "info",
    });
  });

  it("expands explicit folder simplify scope directories recursively", async () => {
    const runtime = createMockPiRuntime();
    const { ctx } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler(
      "folder extensions/code-improvement/__fixtures__/folder-scope --yes",
      ctx as never,
    );

    const content = runtime.sentUserMessages[0]?.content ?? "";
    expect(content).toContain(
      "- extensions/code-improvement/__fixtures__/folder-scope/README.md",
    );
    expect(content).toContain(
      "Ignored lockfiles (read-only, 1):\n- extensions/code-improvement/__fixtures__/folder-scope/bun.lock",
    );
    expect(content).toContain(
      "- extensions/code-improvement/__fixtures__/folder-scope/src/good.ts",
    );
  });

  it("warns and falls back when Git ignore pruning is unavailable", async () => {
    const originalCwd = process.cwd();
    const tempDir = mkdtempSync(join(tmpdir(), "simplify-command-nonrepo-"));
    process.chdir(tempDir);
    writeFileSync("safe.ts", "export const safe = true;\n");

    try {
      const runtime = createMockPiRuntime();
      const { ctx, notifications } = createMockCtx();

      codeImprovementExtension(runtime.pi as never);
      const command = getRegisteredCommand(runtime.commands, "simplify");

      await command?.handler("folder safe.ts --yes", ctx as never);

      expect(notifications).toContainEqual({
        message:
          "Git ignore checks unavailable; continuing without ignored-file pruning.",
        level: "warning",
      });
      expect(runtime.sentUserMessages[0]?.content).toContain(
        "Editable files (1):\n- safe.ts",
      );
    } finally {
      process.chdir(originalCwd);
    }
  });

  it("excludes unsafe, generated, vendor, and non-text files from expanded folder simplify scopes", async () => {
    const runtime = createMockPiRuntime();
    const { ctx } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler(
      "folder extensions/code-improvement/__fixtures__/folder-scope ../unsafe.ts node_modules --yes",
      ctx as never,
    );

    const content = runtime.sentUserMessages[0]?.content ?? "";
    expect(content).toContain(
      "- extensions/code-improvement/__fixtures__/folder-scope/src/good.ts",
    );
    expect(content).not.toContain(
      "- extensions/code-improvement/__fixtures__/folder-scope/generated/ignored.ts",
    );
    expect(content).not.toContain(
      "- extensions/code-improvement/__fixtures__/folder-scope/node_modules/ignored.ts",
    );
    expect(content).not.toContain(
      "- extensions/code-improvement/__fixtures__/folder-scope/dist/ignored.ts",
    );
    expect(content).toContain("Unsupported changed files (3):");
    expect(content).toContain("- ../unsafe.ts");
    expect(content).toContain(
      "- extensions/code-improvement/__fixtures__/folder-scope/image.png",
    );
    expect(content).toContain("- node_modules");
  });

  it("stops no-UI folder /simplify with explicit unsafe paths unless --yes", async () => {
    const runtime = createMockPiRuntime();
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("folder package.json ../unsafe.ts", ctx as never);

    expect(runtime.sentUserMessages).toEqual([]);
    expect(notifications).toContainEqual({
      message:
        "Unsupported changed files in no-UI /simplify scope require --yes",
      level: "error",
    });
  });

  it("continues after UI confirmation for unsupported non-lock files", async () => {
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "status") {
        return { stdout: " M package.json\n M image.png\n", code: 0 };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx, confirmations } = createMockCtx(true, {
      hasUI: true,
      confirm: true,
    });

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("uncommitted", ctx as never);

    expect(confirmations).toEqual([
      {
        title: "Unsupported changed files",
        message:
          "Continue with 1 unsupported changed files excluded from editable files?",
      },
    ]);
    expect(runtime.sentUserMessages).toHaveLength(1);
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Unsupported changed files (1):\n- image.png",
    );
  });

  it("stops no-UI scoped /simplify with unsupported non-lock files unless --yes", async () => {
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "status") {
        return { stdout: " M package.json\n M image.png\n", code: 0 };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("uncommitted", ctx as never);

    expect(runtime.sentUserMessages).toEqual([]);
    expect(notifications).toContainEqual({
      message:
        "Unsupported changed files in no-UI /simplify scope require --yes",
      level: "error",
    });
  });

  it("continues no-UI scoped /simplify with unsupported non-lock files when --yes", async () => {
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "status") {
        return { stdout: " M package.json\n M image.png\n", code: 0 };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("uncommitted --yes", ctx as never);

    expect(notifications).toEqual([]);
    expect(runtime.sentUserMessages).toHaveLength(1);
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Unsupported changed files (1):\n- image.png",
    );
  });

  it("proceeds for diff scopes that include ignored lockfiles", async () => {
    const runtime = createMockPiRuntime((_command, args) => {
      if (args[0] === "diff") {
        return { stdout: "package.json\nbun.lock\n", code: 0 };
      }
      if (args[0] === "merge-base") {
        return { stdout: "base", code: 0 };
      }
      return { stdout: "", code: 0 };
    });
    const { ctx, notifications } = createMockCtx();

    codeImprovementExtension(runtime.pi as never);
    const command = getRegisteredCommand(runtime.commands, "simplify");

    await command?.handler("branch main --yes", ctx as never);

    expect(notifications).toEqual([]);
    expect(runtime.sentUserMessages).toHaveLength(1);
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Editable files (1):\n- package.json",
    );
    expect(runtime.sentUserMessages[0]?.content).toContain(
      "Ignored lockfiles (read-only, 1):\n- bun.lock",
    );
  });
});
