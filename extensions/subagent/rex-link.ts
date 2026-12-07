// Clickable attach links for Rex: the card prints pi-subagent://attach/<run>?block=<rex block>,
// and a macOS URL handler (scripts/install-subagent-link.sh) runs this file to open
// `pi --attach-subagent <run>` in a Rex float over the parent's window.
// Rex 1.0.2 sends no terminal.url_clicked event for printed links, so a URL handler app
// is the only click hook.
import { execFileSync } from "node:child_process";
import { delimiter } from "node:path";

export const LINK_SCHEME = "pi-subagent";
const TERMINAL_FLAVOR = "com.superlogical.terminal.shell";
const FLOAT_BOUNDS = [0.1, 0.1, 0.8, 0.8];
const runPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const blockPattern = /^block:[0-9a-f-]{36}$/;

export interface AttachLink {
  runId: string;
  block: string;
}

/** The link for a running child, or undefined outside Rex. */
export function attachUrl(
  runId: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const block = env.REX_BLOCK;
  if (!(block && blockPattern.test(block) && runPattern.test(runId))) {
    return undefined;
  }
  return `${LINK_SCHEME}://attach/${runId}?block=${encodeURIComponent(block)}`;
}

/** Strict parse: any page can open this scheme, so accept only our exact shape. */
export function parseAttachUrl(raw: string): AttachLink {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Not a ${LINK_SCHEME} link: ${raw}`);
  }
  const runId = url.pathname.replace(/^\//u, "");
  const block = url.searchParams.get("block") ?? "";
  if (
    url.protocol !== `${LINK_SCHEME}:` ||
    url.hostname !== "attach" ||
    !runPattern.test(runId) ||
    !blockPattern.test(block) ||
    raw !== attachUrl(runId, { REX_BLOCK: block })
  ) {
    throw new Error(`Invalid ${LINK_SCHEME} link: ${raw}`);
  }
  return { runId, block };
}

interface View {
  windows: {
    window_id: string;
    layers: { blocks: { block_id: string }[] | null }[];
  }[];
}

type RexCall = (
  session: string | undefined,
  method: string,
  args: object,
) => unknown;

const rexCall: RexCall = (session, method, args) =>
  JSON.parse(
    execFileSync(
      "rex",
      [
        "api",
        "call",
        ...(session ? ["-s", session] : []),
        method,
        JSON.stringify(args),
      ],
      { encoding: "utf8", timeout: 5000 },
    ),
  );

/** Open `pi --attach-subagent <run>` in a float over the window holding the link's block. */
export function openAttachFloat(
  link: AttachLink,
  pi: string,
  call: RexCall = rexCall,
): void {
  const { sessions } = call(undefined, "session.list", {}) as {
    sessions: { session_id: string }[] | null;
  };
  for (const { session_id: session } of sessions ?? []) {
    const view = call(session, "session.view", {}) as View;
    const window = view.windows.find((w) =>
      w.layers.some((l) => l.blocks?.some((b) => b.block_id === link.block)),
    );
    if (!window) {
      continue;
    }
    call(session, "session.new_layer", {
      window_id: window.window_id,
      bounds: FLOAT_BOUNDS,
      focus: true,
      layout: {
        block: {
          flavor: TERMINAL_FLAVOR,
          label: `subagent · ${link.runId.slice(0, 8)}`,
          options: {
            shell: "none",
            command: [pi, "--attach-subagent", link.runId],
            path_prepend: (process.env.PATH ?? "")
              .split(delimiter)
              .filter(Boolean),
          },
        },
      },
    });
    return;
  }
  throw new Error("Rex could not find the terminal that printed the link.");
}

if (import.meta.main) {
  const [pi, raw] = process.argv.slice(2);
  try {
    if (!(pi && raw)) {
      throw new Error("usage: bun rex-link.ts <pi-path> <pi-subagent-url>");
    }
    openAttachFloat(parseAttachUrl(raw), pi);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
