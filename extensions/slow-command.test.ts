import { describe, expect, it } from "bun:test";

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { createSlowCommandExtension } from "./slow-command";

type Handler = (event: unknown, ctx: unknown) => unknown;

interface ReminderEntry {
  type: string;
  customType: string;
  content: string;
  display: boolean;
}

const OPUS_5_6 = { provider: "claude-code", id: "claude-opus-5-6" };
const SONNET_5_6 = { provider: "claude-code", id: "claude-sonnet-5-6" };

/** The fake API has no `sendMessage`, so a queued reminder fails the test. */
function harness(model: unknown = OPUS_5_6) {
  const handlers = new Map<string, Handler>();
  let now = 1_000_000;
  createSlowCommandExtension(() => now)({
    on: (name: string, handler: Handler) => handlers.set(name, handler),
  } as unknown as ExtensionAPI);
  const tool = (event: Record<string, unknown>) =>
    handlers.get("tool_execution_end")?.(
      { toolName: "bash", ...event },
      { model },
    );
  const endTurn = (entries: unknown[] = [], signal?: AbortSignal) =>
    handlers.get("turn_end")?.(
      { outcome: "completed", entries },
      { model, signal },
    ) as { entries: ReminderEntry[]; continue?: boolean } | undefined;
  return {
    advance: (ms: number) => {
      now += ms;
    },
    tool,
    endTurn,
    slowTurn: () => {
      tool({ durationMs: 20_000 });
      return endTurn();
    },
    project: (messages: unknown[], requestModel: unknown = model) =>
      handlers.get("context_with_system")?.(
        { messages },
        { model: requestModel },
      ) as { messages: unknown[] } | undefined,
  };
}

describe("slow-command reminder", () => {
  it("stores one hidden reminder with the turn's tool results", () => {
    const run = harness();
    run.tool({ durationMs: 15_001 });
    run.tool({ durationMs: 90_000 });
    const earlier = { type: "custom", customType: "other" };
    const result = run.endTurn([earlier]);

    expect(result?.entries).toHaveLength(2);
    expect(result?.entries[0]).toEqual(earlier as never);
    const reminder = result?.entries[1];
    expect(reminder?.type).toBe("custom_message");
    expect(reminder?.display).toBe(false);
    // Opus 5.6 can ignore a system message that has no introductory line.
    expect(reminder?.content).toStartWith(
      "This app received the following while you were working.",
    );
    expect(reminder?.content).toContain("One of your commands was slow.");
    // Asking for a request here would answer again after the run should end.
    expect(result?.continue).toBeUndefined();
  });

  it("stays quiet for fast, unmeasured, and non-bash calls", () => {
    const run = harness();
    run.tool({ durationMs: 15_000 });
    run.tool({});
    run.tool({ toolName: "subagent", durationMs: 90_000 });

    expect(run.endTurn()).toBeUndefined();
  });

  it("reminds at most once per minute", () => {
    const run = harness();
    expect(run.slowTurn()).toBeDefined();
    run.advance(59_999);
    expect(run.slowTurn()).toBeUndefined();
    run.advance(1);
    expect(run.slowTurn()).toBeDefined();
  });

  it("drops the reminder when the run is aborted", () => {
    const run = harness();
    run.tool({ durationMs: 20_000 });
    // Pi reports the outcome "completed" for the turn of an aborted command.
    expect(run.endTurn([], AbortSignal.abort())).toBeUndefined();
    expect(run.endTurn()).toBeUndefined();
    expect(run.slowTurn()).toBeDefined();
  });

  it("stays quiet on other models", () => {
    const radius = { provider: "radius", id: "claude-opus-5-6" };
    for (const model of [SONNET_5_6, radius, null]) {
      expect(harness(model).slowTurn()).toBeUndefined();
    }
  });

  it("sends stored reminders in place with the system role", () => {
    const run = harness();
    const customType = run.slowTurn()?.entries[0]?.customType;
    // An older wording must replay unchanged, or Opus 5.6 rejects the history.
    const content = "older reminder wording";
    const stored = { role: "custom", customType, content, timestamp: 5 };
    const other = { role: "custom", customType: "other", content: "x" };
    const user = { role: "user", content: "hi" };

    expect(run.project([user, stored, other])?.messages).toEqual([
      user,
      { role: "system", content, timestamp: 5 },
      other,
    ]);
    expect(run.project([stored], SONNET_5_6)).toBeUndefined();
    expect(run.project([user, other])).toBeUndefined();
  });
});
