import { createHash, randomUUID } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  realpath,
  rmdir,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Apache-2.0 adaptation of mitsuhiko/agent-stuff, d265b8e. Modified for SupaPi: reusable bounded runner, trusted roles and validated evidence.
import {
  getAgentDir,
  getPackageDir,
  truncateHead,
  type ExtensionAPI,
  type ExtensionContext,
} from "@earendil-works/pi-coding-agent";

import { isRecord, loadAgent, resolveAgentResources, within } from "./agents";
import type { Thinking } from "./agents";
import {
  startDialogRelay,
  type DialogRelay,
  type ParentUI,
} from "./dialog-relay";
import {
  atomicJson,
  schemaHash,
  validateResult,
  validateSchema,
  type ChildConfig,
  type ChildResult,
} from "./protocol";
import type { JsonValue } from "./protocol";
import { attachUrl } from "./rex-link";
import { checkAbort, withSessionSlot } from "./scheduler";
import { providerExtensions, selectSettings } from "./settings";
export interface SubagentParams {
  task: string;
  agent?: string;
  cwd?: string;
  provider?: string;
  model?: string;
  thinking?: Thinking;
  schema?: Record<string, unknown>;
}
export interface SubagentResult {
  runId: string;
  agent?: string;
  provider: string;
  model: string;
  thinking: Thinking;
  output: string;
  structuredOutput?: JsonValue;
  resultPath: string;
  sessionFile?: string;
}
export interface SubagentUpdate {
  runId: string;
  status: "queued" | "running";
  text: string;
  attachCommand?: string;
  /** Clickable pi-subagent:// link; set only inside Rex. */
  attachUrl?: string;
}
export interface RunOptions {
  signal?: AbortSignal;
  onUpdate?: (update: SubagentUpdate) => void;
}
export type RunnerAPI = Pick<ExtensionAPI, "exec" | "getThinkingLevel">;
export type RunnerContext = Pick<
  ExtensionContext,
  "cwd" | "model" | "isProjectTrusted" | "scopedModels"
> & {
  signal?: AbortSignal;
  sessionManager: Pick<ExtensionContext["sessionManager"], "getSessionId">;
  modelRegistry: Pick<
    ExtensionContext["modelRegistry"],
    "find" | "hasConfiguredAuth"
  >;
  /** Parent surface for relayed child dialogs; absent or without UI, they are denied. */
  hasUI?: boolean;
  ui?: ParentUI;
};
/** Last pane lines above the child's bottom editor box, which only repeats chrome. */
export function paneActivity(capture: string): string {
  const lines = capture.replace(/\r/g, "").trimEnd().split("\n");
  const top = lines.findLastIndex((line) => line.startsWith("╭"));
  const activity =
    top >= 0 && lines.slice(top + 1).some((line) => line.startsWith("╰"))
      ? lines.slice(0, top)
      : lines;
  return activity.join("\n").trimEnd().split("\n").slice(-18).join("\n").trim();
}
function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}
const bootstrap = fileURLToPath(new URL("./child.ts", import.meta.url));
async function ownerDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if ((await lstat(directory)).isSymbolicLink()) {
    throw new Error("Subagent evidence directory must not be a symlink");
  }
  await chmod(directory, 0o700);
}
async function removeSocket(socket: string, directory: string): Promise<void> {
  try {
    await unlink(socket);
  } catch (error) {
    if (!isRecord(error) || error.code !== "ENOENT") {
      throw error;
    }
  }
  await rmdir(directory);
}
const EXIT_GRACE_MS = 2000;
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    // ESRCH: gone. EPERM: the pid now belongs to another user, so not our child.
    return false;
  }
}
async function waitGone(pid: number): Promise<boolean> {
  const deadline = Date.now() + EXIT_GRACE_MS;
  while (processAlive(pid) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return !processAlive(pid);
}
// tmux teardown sends SIGHUP without awaiting exit; settle only once the child is gone.
async function awaitExit(pid: number): Promise<void> {
  if (await waitGone(pid)) {
    return;
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    return;
  }
  await waitGone(pid);
}
async function delay(signal: AbortSignal): Promise<void> {
  checkAbort(signal);
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new Error("Subagent aborted."));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, 500);
    signal.addEventListener("abort", abort, { once: true });
  });
}
async function privateEvidence(file: string): Promise<void> {
  const info = await lstat(file);
  if (
    !info.isFile() ||
    info.mode % 512 !== 0o600 ||
    (process.getuid && info.uid !== process.getuid())
  ) {
    throw new Error(
      `Child evidence must be an owner-only regular file: ${file}`,
    );
  }
  if (info.size > 16 * 1024 * 1024) {
    throw new Error("Child evidence exceeds 16 MiB limit");
  }
}
async function validateSession(
  file: string,
  directory: string,
  config: ChildConfig,
): Promise<void> {
  await privateEvidence(file);
  if (!within(await realpath(directory), await realpath(file))) {
    throw new Error("Child session path escaped evidence directory");
  }
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(8192);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const first = buffer.toString("utf8", 0, bytesRead).split("\n", 1)[0];
    const header: unknown = JSON.parse(first);
    if (
      !isRecord(header) ||
      header.type !== "session" ||
      header.id !== config.runId ||
      header.cwd !== config.cwd
    ) {
      throw new Error("Mismatched child session header");
    }
  } finally {
    await handle.close();
  }
}
async function readResult(
  file: string,
  config: ChildConfig,
): Promise<ReturnType<typeof validateResult> | undefined> {
  let text: string;
  try {
    await privateEvidence(file);
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isRecord(error) && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  return validateResult(JSON.parse(text), config);
}
function resourceArgs(config: ChildConfig): string[] {
  const args: string[] = [];
  if (
    config.agent?.extensions === false ||
    Array.isArray(config.agent?.extensions)
  ) {
    args.push("--no-extensions");
    args.push("--extension", "builtin:codemode");
  }
  for (const resource of config.providerExtensions ?? []) {
    args.push("--extension", resource);
  }
  if (Array.isArray(config.agent?.extensions)) {
    for (const resource of config.agent.extensions) {
      args.push(
        "--extension",
        path.resolve(path.dirname(config.agent.file), resource),
      );
    }
  }
  if (config.agent?.skills === false || Array.isArray(config.agent?.skills)) {
    args.push("--no-skills");
  }
  if (Array.isArray(config.agent?.skills)) {
    for (const resource of config.agent.skills) {
      args.push(
        "--skill",
        path.resolve(path.dirname(config.agent.file), resource),
      );
    }
  }
  return args;
}
export async function runSubagent(
  pi: RunnerAPI,
  ctx: RunnerContext,
  params: SubagentParams,
  options: RunOptions = {},
): Promise<SubagentResult> {
  if (typeof params.task !== "string" || !params.task.trim()) {
    throw new Error("Subagent task must not be empty.");
  }
  if (params.schema !== undefined) {
    validateSchema(params.schema);
  }
  const runId = randomUUID();
  const parentSessionId = ctx.sessionManager.getSessionId();
  return withSessionSlot(
    parentSessionId,
    options.signal && ctx.signal
      ? AbortSignal.any([options.signal, ctx.signal])
      : (options.signal ?? ctx.signal),
    () =>
      options.onUpdate?.({
        runId,
        status: "queued",
        text: "Waiting for a parent subagent slot (maximum four).",
      }),
    async (signal) => {
      const agent =
        params.agent === undefined
          ? undefined
          : await resolveAgentResources(
              await loadAgent(
                params.agent,
                ctx.cwd,
                path.join(getAgentDir(), "agents"),
                ctx.isProjectTrusted(),
              ),
              ctx.cwd,
            );
      const selection = selectSettings(pi, ctx, params, agent);
      const cwd = await realpath(path.resolve(ctx.cwd, params.cwd ?? "."));
      if (!(await stat(cwd)).isDirectory()) {
        throw new Error("Subagent cwd is not a directory");
      }
      const trusted =
        ctx.isProjectTrusted() && within(await realpath(ctx.cwd), cwd);
      // Restricted children skip discovery, so keep the extensions that register the selected provider.
      const keptExtensions =
        agent?.extensions === false || Array.isArray(agent?.extensions)
          ? await providerExtensions(getAgentDir(), selection.provider)
          : [];
      const config: ChildConfig = {
        version: 1,
        runId,
        parentSessionId,
        cwd,
        ...selection,
        trusted,
        agent,
        ...(keptExtensions.length
          ? { providerExtensions: keptExtensions }
          : {}),
        schema: params.schema,
        schemaHash: schemaHash(params.schema),
      };
      const root = path.join(getAgentDir(), "subagents");
      await ownerDirectory(root);
      const parentDirectory = path.join(
        root,
        createHash("sha256").update(parentSessionId).digest("hex").slice(0, 24),
      );
      await ownerDirectory(parentDirectory);
      const runDirectory = path.join(parentDirectory, runId);
      await ownerDirectory(runDirectory);
      const sessionDirectory = path.join(runDirectory, "session");
      await ownerDirectory(sessionDirectory);
      const resultPath = path.join(runDirectory, "result.json");
      const configPath = path.join(runDirectory, "config.json");
      const taskPath = path.join(runDirectory, "task.md");
      const socketDirectory = await mkdtemp(path.join(tmpdir(), "pi-sa-"));
      await chmod(socketDirectory, 0o700);
      const socket = path.join(socketDirectory, "s");
      config.dialogSocket = path.join(socketDirectory, "d");
      const session = `pi-subagent-${runId}`;
      const target = `${session}:0.0`;
      const tmux = async (...args: string[]) =>
        pi.exec("tmux", ["-f", "/dev/null", "-S", socket, ...args], {
          timeout: 5000,
        });
      const requireTmux = async (...args: string[]) => {
        const result = await tmux(...args);
        if (result.code !== 0) {
          throw new Error(
            result.stderr.trim() ||
              result.stdout.trim() ||
              "tmux command failed",
          );
        }
        return result;
      };
      const attachCommand = `pi --attach-subagent ${runId}`;
      const attachLink = attachUrl(runId);
      const invocation =
        config.agent?.skills === false || Array.isArray(config.agent?.skills)
          ? [
              "bun",
              fileURLToPath(new URL("./host-entry.ts", import.meta.url)),
              getPackageDir(),
            ]
          : [
              process.execPath,
              path.join(getPackageDir(), "dist", "bundle", "cli.js"),
              "--provider",
              selection.provider,
              "--model",
              selection.model,
              "--thinking",
              selection.thinking,
              "--session-dir",
              sessionDirectory,
              "--session-id",
              runId,
              "--name",
              session,
              trusted ? "--approve" : "--no-approve",
              ...resourceArgs(config),
              "--extension",
              bootstrap,
              `@${taskPath}`,
            ];
      const launchScript = `umask 077; exec env SUPA_PI_SUBAGENT_CONFIG=${shellQuote(configPath)} ${invocation.map(shellQuote).join(" ")}`;
      const launchPath = path.join(runDirectory, "launch.sh");
      const command = `exec /bin/sh ${shellQuote(launchPath)}`;
      let created = false;
      let childPid: number | undefined;
      let relay: DialogRelay | undefined;
      let pane = "";
      const startedAt = Date.now();
      let reported: ChildResult | undefined;
      const kill = async () => {
        if (created) {
          await tmux("kill-session", "-t", session);
        }
      };
      const abort = () => {
        void kill();
      };
      signal.addEventListener("abort", abort, { once: true });
      try {
        checkAbort(signal);
        // Inside try: the finally removes the socket directory if a write fails.
        await atomicJson(configPath, config);
        await writeFile(taskPath, params.task, { mode: 0o600 });
        await writeFile(launchPath, `${launchScript}\n`, { mode: 0o600 });
        relay = await startDialogRelay(config.dialogSocket, {
          label: `Subagent ${agent?.name ?? "generic"} ${runId}: `,
          // Read per dialog: ctx.ui is replaced on rebind, and a stale ctx throws (denied).
          parentUI: () => (ctx.hasUI ? ctx.ui : undefined),
          signal,
        });
        await requireTmux(
          "new-session",
          "-d",
          "-s",
          session,
          "-n",
          "pi",
          "-c",
          cwd,
          "/bin/sh",
          "-i",
        );
        created = true;
        checkAbort(signal);
        // The launcher execs, so the pane process becomes the child Pi; list-panes avoids display-message probes.
        const panes = await tmux(
          "list-panes",
          "-t",
          target,
          "-F",
          "#{pane_pid}",
        );
        const pid = Number.parseInt(panes.stdout.trim(), 10);
        childPid = panes.code === 0 && pid > 0 ? pid : undefined;
        await requireTmux(
          "set-window-option",
          "-t",
          `${session}:0`,
          "remain-on-exit",
          "on",
        );
        await atomicJson(path.join(runDirectory, "attach.json"), {
          version: 1,
          runId,
          socket,
          session,
        });
        await requireTmux("send-keys", "-t", target, "-l", "--", command);
        await requireTmux("send-keys", "-t", target, "Enter");
        let ready = false;
        while (true) {
          checkAbort(signal);
          try {
            const startupError: unknown = JSON.parse(
              await readFile(
                path.join(runDirectory, "startup-error.json"),
                "utf8",
              ),
            );
            if (
              !isRecord(startupError) ||
              typeof startupError.error !== "string"
            ) {
              throw new Error("Malformed child startup error");
            }
            throw new Error(startupError.error);
          } catch (error) {
            if (!isRecord(error) || error.code !== "ENOENT") {
              throw error;
            }
          }
          const result = await readResult(resultPath, config);
          if (result) {
            reported = result;
            if (result.sessionFile) {
              await validateSession(
                result.sessionFile,
                sessionDirectory,
                config,
              );
            }
            if (result.status === "completed" && !result.sessionFile) {
              throw new Error("Missing saved child session");
            }
            if (result.status !== "completed") {
              throw new Error(result.error ?? "Subagent failed");
            }
            const text = truncateHead(result.output);
            return {
              runId,
              ...selection,
              agent: agent?.name,
              output:
                text.content +
                (text.truncated
                  ? `\n[Output capped. Complete evidence: ${resultPath}]`
                  : ""),
              structuredOutput: result.structuredOutput,
              resultPath,
              sessionFile: result.sessionFile,
            };
          }
          const capture = await requireTmux(
            "capture-pane",
            "-p",
            "-J",
            "-t",
            target,
          );
          pane = paneActivity(capture.stdout);
          options.onUpdate?.({
            runId,
            status: "running",
            text: pane,
            attachCommand,
            ...(attachLink ? { attachUrl: attachLink } : {}),
          });
          checkAbort(signal);
          const dead = await requireTmux(
            "display-message",
            "-p",
            "-t",
            target,
            "#{pane_dead}",
          );
          if (dead.stdout.trim() === "1") {
            // A report is atomically renamed before shutdown; re-read after the pane observation to close the race.
            const final = await readResult(resultPath, config);
            if (!final) {
              throw new Error(`Child exited without reporting. ${pane}`);
            }
            continue;
          }
          if (!ready) {
            try {
              const raw: unknown = JSON.parse(
                await readFile(path.join(runDirectory, "ready.json"), "utf8"),
              );
              if (!isRecord(raw) || raw.runId !== runId) {
                throw new Error("Mismatched child readiness");
              }
              ready = true;
            } catch (error) {
              if (!isRecord(error) || error.code !== "ENOENT") {
                throw error;
              }
            }
            if (!ready && Date.now() - startedAt > 30_000) {
              throw new Error("Child startup timed out");
            }
          }
          await delay(signal);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await atomicJson(path.join(runDirectory, "failure.json"), {
          runId,
          parentSessionId,
          error: message,
          pane,
          reported,
          aborted: signal.aborted,
        });
        throw new Error(`${message}\nEvidence: ${runDirectory}`, {
          cause: error,
        });
      } finally {
        signal.removeEventListener("abort", abort);
        await kill();
        if (created) {
          await tmux("kill-server");
        }
        if (childPid !== undefined) {
          await awaitExit(childPid);
        }
        await relay?.close();
        await removeSocket(socket, socketDirectory);
      }
    },
  );
}
export { cancelSessionSubagents } from "./scheduler";
