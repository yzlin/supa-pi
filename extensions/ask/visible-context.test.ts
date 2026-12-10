import { describe, expect, it } from "bun:test";

import ask from "./index";

// Shape of a real miss (session 01a1ab6c): after tool calls and hidden
// thinking, the agent asked "Given those costs, ..." with no visible text, so
// the user could not see the costs.
const COSTS_ASK = {
  questions: [
    {
      id: "detect",
      prompt:
        "Given those costs, should I still add the GitHub-hosted detect job?",
      options: [
        {
          value: "drop",
          label: "Drop it: do checkout reuse + merge only",
          description: "Recommended. Leaves the gated workflows untouched.",
        },
        {
          value: "keep",
          label: "Do it anyway",
          description: "About 4 billed GitHub minutes per push.",
        },
      ],
    },
  ],
};

function registerTool() {
  let tool: { execute: (...args: unknown[]) => Promise<unknown> } | undefined;
  ask({
    registerTool(registered: typeof tool) {
      tool = registered;
    },
    registerCommand() {
      return;
    },
    on() {
      return;
    },
  } as never);
  if (!tool) {
    throw new Error("ask tool was not registered");
  }
  return tool;
}

function assistant(text?: string) {
  return {
    type: "message",
    message: {
      role: "assistant",
      content: [
        { type: "thinking", thinking: "The detect job costs 4 min per push." },
        ...(text ? [{ type: "text", text }] : []),
        { type: "toolCall", name: "ask", arguments: {} },
      ],
    },
  };
}

const bareAssistant = {
  type: "message",
  message: {
    role: "assistant",
    content: [{ type: "toolCall", name: "ask", arguments: {} }],
  },
};

// Header bytes of a real Anthropic signature from session 01a2586e; the kind
// tag ("thinking" or "narration") sits near the start.
function signature(kind: "thinking" | "narration"): string {
  const header = Buffer.from([
    0x08,
    0x04,
    0x12,
    0x8a,
    0x0e,
    0x0a,
    0x11,
    0x08,
    0x14,
    0x18,
    0x02,
    0x38,
    0x01,
    0x42,
    kind.length,
  ]);
  return Buffer.concat([
    header,
    Buffer.from(kind, "latin1"),
    Buffer.from([0x12, 0x0c, 0x95, 0x4b, 0x4b, 0xdb]),
  ]).toString("base64");
}

function narratedAssistant() {
  return {
    type: "message",
    message: {
      role: "assistant",
      content: [
        {
          type: "thinking",
          thinking: "Some private reasoning about guard rewrites.",
          thinkingSignature: signature("thinking"),
        },
        {
          type: "thinking",
          thinking:
            "The detect job costs about 4 billed minutes per push and needs 3 guard rewrites.",
          thinkingSignature: signature("narration"),
        },
        { type: "toolCall", name: "ask", arguments: {} },
      ],
    },
  };
}

function promptOf(value: unknown): string | undefined {
  return (value as { details: { questions: { prompt: string }[] } }).details
    .questions[0]?.prompt;
}

const toolResult = {
  type: "message",
  message: { role: "toolResult", content: [{ type: "text", text: "ok" }] },
};

// Earlier in the turn the agent wrote a progress note, then kept working.
function branchEndingWith(current: ReturnType<typeof assistant>) {
  return [
    { type: "message", message: { role: "user", content: "optimize CI" } },
    assistant("Progress: mapping which guards read the detect step."),
    toolResult,
    current,
  ];
}

async function execute(params: unknown, branch: unknown[]) {
  let opened = false;
  const value = await registerTool().execute(
    "tool-call",
    params,
    undefined,
    undefined,
    {
      hasUI: true,
      sessionManager: { getBranch: () => branch },
      ui: {
        custom() {
          opened = true;
          return;
        },
        notify() {
          return;
        },
      },
    },
  );
  return { value, opened };
}

function textOf(value: unknown): string | undefined {
  return (value as { content: { text: string }[] }).content[0]?.text;
}

describe("ask visible context", () => {
  it("refuses an ask whose reply has no text and no thinking", async () => {
    const { value, opened } = await execute(
      COSTS_ASK,
      branchEndingWith(bareAssistant),
    );
    expect(opened).toBe(false);
    expect(value).toMatchObject({
      content: [
        {
          type: "text",
          text: expect.stringContaining("this reply has no visible text"),
        },
      ],
      details: { cancelled: true },
    });
  });

  // Session 01a2586e: Opus wrote its user-facing summary in a "narration"
  // thinking block (hidden by hideThinkingBlock); the guard refused twice and
  // the user only saw "Cancelled". Now the dialog shows that narration.
  it("opens with the narration block as context when the reply has no text", async () => {
    const { value, opened } = await execute(COSTS_ASK, [
      ...branchEndingWith(assistant("note")).slice(0, -1),
      narratedAssistant(),
    ]);
    expect(opened).toBe(true);
    const prompt = promptOf(value);
    expect(prompt).toStartWith("The detect job costs about 4 billed minutes");
    expect(prompt).not.toContain("private reasoning");
    expect(prompt).toContain(COSTS_ASK.questions[0]?.prompt);
  });

  it("falls back to the latest thinking block when none is tagged narration", async () => {
    const { value, opened } = await execute(
      COSTS_ASK,
      branchEndingWith(assistant()),
    );
    expect(opened).toBe(true);
    expect(promptOf(value)).toStartWith("The detect job costs 4 min per push.");
  });

  it("tells the agent to stop calling ask on a repeat refusal in the same turn", async () => {
    const first = await execute(COSTS_ASK, branchEndingWith(bareAssistant));
    const firstText = textOf(first.value);
    expect(firstText).not.toContain("do not call ask again");

    const refusal = {
      type: "message",
      message: {
        role: "toolResult",
        toolName: "ask",
        content: [{ type: "text", text: firstText }],
      },
    };
    const second = await execute(COSTS_ASK, [
      ...branchEndingWith(bareAssistant),
      refusal,
      bareAssistant,
    ]);
    expect(second.opened).toBe(false);
    expect(textOf(second.value)).toContain("do not call ask again");

    // A new user message starts a new turn, so the count resets.
    const nextTurn = await execute(COSTS_ASK, [
      ...branchEndingWith(bareAssistant),
      refusal,
      { type: "message", message: { role: "user", content: "continue" } },
      bareAssistant,
    ]);
    expect(textOf(nextTurn.value)).not.toContain("do not call ask again");
  });

  it("refuses when only earlier tool calls in the same reply have results", async () => {
    const { opened } = await execute(COSTS_ASK, [
      ...branchEndingWith(bareAssistant),
      toolResult,
    ]);
    expect(opened).toBe(false);
  });

  it("opens the same ask once the reply states the costs", async () => {
    const { opened } = await execute(
      COSTS_ASK,
      branchEndingWith(
        assistant(
          "The detect job costs about 4 billed minutes per push and needs 3 guard rewrites.",
        ),
      ),
    );
    expect(opened).toBe(true);
  });

  it("opens an ask whose options carry previews", async () => {
    const withPreview = {
      questions: [
        {
          ...COSTS_ASK.questions[0],
          options: COSTS_ASK.questions[0]?.options.map((option) => ({
            ...option,
            preview: `${option.label}: about 4 billed minutes per push.`,
          })),
        },
      ],
    };
    const { opened } = await execute(
      withPreview,
      branchEndingWith(bareAssistant),
    );
    expect(opened).toBe(true);
  });
});
