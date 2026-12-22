/**
 * Slow-command reminder for Claude Opus 5.6.
 *
 * Opus 5.6 can spend a long time in tests, builds, and scripts. Anthropic's
 * prompting guide says to send this reminder as a mid-conversation `system`
 * message when a command takes over 15 seconds, at most once per minute, and
 * to keep each one in the history:
 * https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6#slow-commands
 *
 * Pi has no API for a persisted system message from an extension, so the
 * reminder is stored as a custom message, which Pi would send with the `user`
 * role, and `context_with_system` changes the role on every request.
 *
 * `turn_end` stores it with the tool results. Do not queue it with
 * `pi.sendMessage`: Pi delivers one queued message per turn, so a reminder
 * behind a user's steering message arrives after the final answer, and that
 * request fails because the history then ends with an assistant message.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const REMINDER_TYPE = "slow-command-reminder";
const SLOW_COMMAND_MS = 15_000;
const REMINDER_INTERVAL_MS = 60_000;

// The first line is ours: without an introduction, Opus 5.6 can ignore a
// system message that follows tool results. The rest is the guide's text.
const REMINDER = `This app received the following while you were working.

One of your commands was slow. From now on, make slow commands finish sooner. Still run every test and check you normally would, just as often, including the slow ones. Split slow commands, such as test suites, into parts that don't depend on each other and run them at the same time in one tool call. When you write a script to check or measure something, make it finish in about a minute, unless you need a longer run to get a reliable answer. Don't save time in a way that could overload the computer, damage the user's project, or make the results less reliable. Before deleting something you didn't create, look at what it contains, and ask first if it holds anything the user didn't mention. Still ask for authorization when you normally would, and keep working if the user asked you to.`;

function isOpus56(
  model: { provider: string; id: string } | undefined,
): boolean {
  return model?.provider === "claude-code" && model.id === "claude-opus-5-6";
}

export function createSlowCommandExtension(now: () => number) {
  return (pi: ExtensionAPI): void => {
    let slowCommandInTurn = false;
    let lastReminderAt = Number.NEGATIVE_INFINITY;

    pi.on("tool_execution_end", (event) => {
      if (
        event.toolName === "bash" &&
        (event.durationMs ?? 0) > SLOW_COMMAND_MS
      ) {
        slowCommandInTurn = true;
      }
    });

    pi.on("turn_end", (event, ctx) => {
      const slow = slowCommandInTurn;
      slowCommandInTurn = false;
      if (
        !slow ||
        // Not `event.outcome`: Pi reports "completed" for the turn that holds
        // an aborted command.
        ctx.signal?.aborted ||
        !isOpus56(ctx.model) ||
        now() - lastReminderAt < REMINDER_INTERVAL_MS
      ) {
        return;
      }
      lastReminderAt = now();
      return {
        entries: [
          ...event.entries,
          {
            type: "custom_message" as const,
            customType: REMINDER_TYPE,
            content: REMINDER,
            display: false,
          },
        ],
      };
    });

    pi.on("context_with_system", (event, ctx) => {
      if (!isOpus56(ctx.model)) {
        return;
      }
      let changed = false;
      const messages = event.messages.map((message) => {
        if (
          message.role !== "custom" ||
          message.customType !== REMINDER_TYPE ||
          typeof message.content !== "string"
        ) {
          return message;
        }
        changed = true;
        return {
          role: "system" as const,
          // The stored text, not REMINDER: Opus 5.6 rejects changed history.
          content: message.content,
          timestamp: message.timestamp,
        };
      });
      return changed ? { messages } : undefined;
    });
  };
}

export default createSlowCommandExtension(Date.now);
