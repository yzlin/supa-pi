/**
 * Guard against an ask that depends on findings the user never saw. The
 * failing shape: the agent works through tool calls, reasons in hidden
 * thinking, then calls ask with "Given those costs, ..." and no visible text.
 * Progress notes written earlier in the turn do not carry the findings, so the
 * ask call's own assistant message must say what the question depends on.
 *
 * When that message has no text but has thinking, the dialog shows the
 * thinking as context instead of refusing. Session 01a2586e: Opus wrote its
 * user-facing summary in "narration" thinking blocks, which hideThinkingBlock
 * hides, and every retry after a refusal did the same.
 */

import type { QuestionInput } from "../shared/ask-ui/types";

interface BranchEntry {
  type: string;
  message?: { role?: string; toolName?: string; content?: unknown };
}

interface ThinkingBlock {
  thinking: string;
  signature: string;
}

function textBodies(content: unknown): string[] {
  if (typeof content === "string") {
    return [content];
  }
  if (!Array.isArray(content)) {
    return [];
  }
  return content.flatMap((block: unknown) => {
    if (typeof block !== "object" || block === null) {
      return [];
    }
    const fields = block as Record<string, unknown>;
    return fields.type === "text" && typeof fields.text === "string"
      ? [fields.text]
      : [];
  });
}

function thinkingBlocks(content: unknown): ThinkingBlock[] {
  if (!Array.isArray(content)) {
    return [];
  }
  return content.flatMap((block: unknown) => {
    if (typeof block !== "object" || block === null) {
      return [];
    }
    const fields = block as Record<string, unknown>;
    if (
      fields.type !== "thinking" ||
      fields.redacted === true ||
      typeof fields.thinking !== "string" ||
      fields.thinking.trim() === ""
    ) {
      return [];
    }
    const signature =
      typeof fields.thinkingSignature === "string"
        ? fields.thinkingSignature
        : "";
    return [{ thinking: fields.thinking.trim(), signature }];
  });
}

// Anthropic signatures are opaque base64 protobuf; the block kind appears as a
// short tag ("thinking" or "narration") near the start. Undocumented, so a
// miss only drops to the latest-thinking fallback.
const NARRATION_TAG = "narration";
const SIGNATURE_HEADER_BYTES = 64;

export function isNarration(signature: string): boolean {
  if (signature === "") {
    return false;
  }
  try {
    const header = Buffer.from(signature, "base64")
      .subarray(0, SIGNATURE_HEADER_BYTES)
      .toString("latin1");
    return header.includes(NARRATION_TAG);
  } catch {
    return false;
  }
}

/** Narration blocks if any are tagged, else the latest thinking block. */
function hiddenContext(blocks: readonly ThinkingBlock[]): string {
  const narration = blocks.filter((block) => isNarration(block.signature));
  const chosen = narration.length > 0 ? narration : blocks.slice(-1);
  return chosen.map((block) => block.thinking).join("\n\n");
}

const REFUSAL_PREFIX = "Error: ask refused: this reply has no visible text";

const NO_VISIBLE_CONTEXT_ERROR = `${REFUSAL_PREFIX}, so the user cannot see what the question depends on. The user cannot see your reasoning or tool results. In the same reply, before the ask call, write the findings, numbers, or tradeoffs the choice rests on, then call ask. Or put each option's detail in its preview.`;

// Session 01a1ca6f shows a hint alone may not break a loop, so a repeat
// refusal in the same turn tells the agent to leave the ask tool.
const REPEAT_REFUSAL_STOP =
  " This is a repeat refusal in this turn: do not call ask again. Write the question and its options as plain reply text and end your turn.";

function isRefusal({ message }: BranchEntry): boolean {
  return (
    message?.role === "toolResult" &&
    message.toolName === "ask" &&
    textBodies(message.content).some((text) => text.startsWith(REFUSAL_PREFIX))
  );
}

/** True when ask was already refused for missing context since the last user message. */
function refusedThisTurn(entries: readonly BranchEntry[]): boolean {
  const turnStart = entries.findLastIndex(
    (entry) => entry.message?.role === "user",
  );
  return entries.slice(turnStart + 1).some(isRefusal);
}

export type VisibleContextCheck =
  | { kind: "ok" }
  | { kind: "show"; context: string }
  | { kind: "refuse"; error: string };

/**
 * Decide whether an ask may open as is, must show hidden thinking as its
 * context, or is refused because nothing explains it.
 */
export function checkVisibleContext(
  questions: readonly QuestionInput[],
  entries: readonly BranchEntry[],
): VisibleContextCheck {
  const hasPreview = questions.some((question) =>
    question.options.some((option) => (option.preview ?? "").trim() !== ""),
  );
  if (hasPreview) {
    return { kind: "ok" };
  }
  // Earlier tool calls in the same assistant message may already have results.
  const current = entries.findLast(
    (entry) => entry.type === "message" && entry.message?.role !== "toolResult",
  );
  if (current?.message?.role !== "assistant") {
    return { kind: "ok" };
  }
  const { content } = current.message;
  if (textBodies(content).some((text) => text.trim() !== "")) {
    return { kind: "ok" };
  }
  const blocks = thinkingBlocks(content);
  if (blocks.length > 0) {
    return { kind: "show", context: hiddenContext(blocks) };
  }
  const stop = refusedThisTurn(entries) ? REPEAT_REFUSAL_STOP : "";
  return { kind: "refuse", error: NO_VISIBLE_CONTEXT_ERROR + stop };
}

/** Prepend hidden context to the first question's prompt. */
export function withContext(
  questions: readonly QuestionInput[],
  context: string,
): QuestionInput[] {
  return questions.map((question, index) =>
    index === 0
      ? { ...question, prompt: `${context}\n\n${question.prompt}` }
      : question,
  );
}
