import { describe, expect, it } from "bun:test";

import { attachUrl, openAttachFloat, parseAttachUrl } from "./rex-link";

const runId = "0b6f3f0e-8f4c-4a7e-9d2a-1c3b5e7f9a01";
const block = "block:01a1c0bd-34c3-742a-ab67-b64beffcb8ae";

describe("pi-subagent attach links", () => {
  it("builds a link only inside Rex and parses it back", () => {
    expect(attachUrl(runId, {})).toBeUndefined();
    const url = attachUrl(runId, { REX_BLOCK: block });
    expect(url).toBe(
      `pi-subagent://attach/${runId}?block=${encodeURIComponent(block)}`,
    );
    expect(parseAttachUrl(url ?? "")).toEqual({ runId, block });
  });

  it("rejects links that are not our exact shape", () => {
    for (const bad of [
      "https://attach/x",
      `pi-subagent://other/${runId}?block=${block}`,
      `pi-subagent://attach/../${runId}?block=${block}`,
      `pi-subagent://attach/${runId}`,
      `pi-subagent://attach/${runId}?block=block:x;rm`,
      `pi-subagent://attach/not-a-run?block=${block}`,
    ]) {
      expect(() => parseAttachUrl(bad)).toThrow();
    }
  });

  it("opens the attach command in a float over the link's window", () => {
    const calls: [string | undefined, string, Record<string, unknown>][] = [];
    openAttachFloat({ runId, block }, "/bin/pi", (session, method, args) => {
      calls.push([session, method, args as Record<string, unknown>]);
      if (method === "session.list") {
        return { sessions: [{ session_id: "s1" }, { session_id: "s2" }] };
      }
      if (method === "session.view") {
        const blocks = session === "s2" ? [{ block_id: block }] : [];
        return {
          windows: [{ window_id: `w-${session}`, layers: [{ blocks }] }],
        };
      }
      return {};
    });
    const layer = calls.find(([, method]) => method === "session.new_layer");
    expect(layer?.[0]).toBe("s2");
    expect(layer?.[2]).toMatchObject({
      window_id: "w-s2",
      focus: true,
      layout: {
        block: {
          options: {
            shell: "none",
            command: ["/bin/pi", "--attach-subagent", runId],
          },
        },
      },
    });
  });

  it("fails when no Rex window holds the block", () => {
    expect(() =>
      openAttachFloat({ runId, block }, "pi", (_s, method) =>
        method === "session.list"
          ? { sessions: [{ session_id: "s1" }] }
          : { windows: [] },
      ),
    ).toThrow("Rex could not find the terminal");
  });
});
