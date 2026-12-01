/**
 * /btw command - run a subagent in the background while continuing to work.
 *
 * Usage:
 *   /btw check if there are any TODO comments in src/
 *   /btw -model anthropic/claude-haiku-4-5 count lines of code
 *
 * Inside a Rex terminal (REX_BLOCK set; REX_SESSION optional, otherwise
 * resolved from the block), opens a child Pi in a
 * Rex floating layer with a snapshot of the conversation; follow-ups stay in
 * the float. Outside Rex, fires off an in-process subagent and shows live
 * progress in a widget above the editor, then a rendered custom message.
 *
 * Credits: This extension was originally developed by @pasky. Modified and enhanced by @yzlin.
 */

import type { AgentContext, AgentMessage } from "@earendil-works/pi-agent-core";
import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import {
  createBashTool,
  createEditTool,
  createReadTool,
  createWriteTool,
  getMarkdownTheme,
} from "@earendil-works/pi-coding-agent";
import { Box, Markdown, Spacer, Text } from "@earendil-works/pi-tui";

import {
  BTW_MESSAGE_TYPE,
  buildBtwConversationContext,
  parseBtwArgs,
  resolveModelAndThinking,
} from "./helper";
import { openBtwFloat, rexTarget } from "./rex";
import {
  btwTaskPreview,
  formatToolCall,
  formatUsage,
  renderProgressPlainLines,
  runSubagent,
  type SingleResult,
} from "./subagent";

// ---------------------------------------------------------------------------
// Custom message type
// ---------------------------------------------------------------------------

interface BtwMessageDetails {
  task: string;
  result: SingleResult;
}

// ---------------------------------------------------------------------------
// Extension
// ---------------------------------------------------------------------------

let btwCounter = 0;

export default function (pi: ExtensionAPI) {
  // Track btw widgets waiting for turn_end to remove themselves
  const pendingWidgetRemovals = new Map<string, () => void>();
  // Running btw subagents. A captured command ctx throws once its session
  // ends, so session_shutdown aborts them and their callbacks stop touching it.
  const running = new Set<AbortController>();

  pi.on("session_shutdown", () => {
    for (const controller of running) {
      controller.abort();
    }
    running.clear();
    for (const [, resolve] of pendingWidgetRemovals) {
      resolve();
    }
    pendingWidgetRemovals.clear();
  });

  pi.on("turn_end", () => {
    // Resolve all pending widget removal promises - the steered custom
    // messages render at turn boundary, so widgets can now be removed.
    for (const [, resolve] of pendingWidgetRemovals) {
      resolve();
    }
    pendingWidgetRemovals.clear();
  });

  // --- Filter btw messages out of LLM context (user-facing only) ---
  pi.on("context", (event) => {
    const filtered = event.messages.filter(
      (m: AgentMessage) =>
        !(m.role === "custom" && m.customType === BTW_MESSAGE_TYPE),
    );
    if (filtered.length !== event.messages.length) {
      return { messages: filtered };
    }
  });

  // --- Shared rendering logic for btw results ---
  function renderBtwResult(
    r: SingleResult,
    theme: Theme,
    outputPad = 1,
  ): InstanceType<typeof Box> {
    const icon =
      r.exitCode === 0 ? theme.fg("success", "✓") : theme.fg("error", "✗");

    const box = new Box(outputPad, 1, (t: string) =>
      theme.bg("customMessageBg", t),
    );

    // Single merged header: ✓ btw: <task>
    box.addChild(
      new Text(
        `${icon} ${theme.fg("toolTitle", theme.bold("btw: "))}${theme.fg("dim", r.task)}`,
        0,
        0,
      ),
    );

    if (r.exitCode > 0 && r.errorMessage) {
      box.addChild(
        new Text(theme.fg("error", `Error: ${r.errorMessage}`), 0, 0),
      );
    }

    // Tool calls
    for (const item of r.displayItems) {
      if (item.type === "toolCall") {
        box.addChild(
          new Text(
            theme.fg("muted", "→ ") +
              formatToolCall(item.name, item.args, theme.fg.bind(theme)),
            0,
            0,
          ),
        );
      }
    }

    // Markdown output
    if (r.finalOutput) {
      const mdTheme = getMarkdownTheme();
      box.addChild(new Spacer(1));
      box.addChild(new Markdown(r.finalOutput.trim(), 0, 0, mdTheme));
    }

    // Usage
    const usageStr = formatUsage(r.usage, r.model);
    if (usageStr) {
      box.addChild(new Text(theme.fg("dim", usageStr), 0, 0));
    }

    return box;
  }

  // --- Custom message renderer: always shows full markdown output ---
  pi.registerMessageRenderer<BtwMessageDetails>(
    BTW_MESSAGE_TYPE,
    (message, { outputPad }, theme) => {
      const details = message.details;
      if (!details?.result) {
        return;
      }
      return renderBtwResult(details.result, theme, outputPad);
    },
  );

  // --- /btw command ---
  pi.registerCommand("btw", {
    description:
      "Run a single-shot subagent in the background (-model <provider/id>)",
    handler: async (args, ctx) => {
      const { model: modelOpt, task } = parseBtwArgs(args);
      if (!task) {
        ctx.ui.notify("Usage: /btw [-model <provider/id>] <prompt>", "error");
        return;
      }

      if (!ctx.model) {
        ctx.ui.notify("No model selected.", "error");
        return;
      }

      const {
        model: targetModel,
        thinkingLevel,
        error: modelError,
      } = resolveModelAndThinking(
        ctx.modelRegistry,
        ctx.model,
        pi.getThinkingLevel(),
        { model: modelOpt },
        ctx.scopedModels,
      );

      if (modelError) {
        ctx.ui.notify(modelError, "error");
        return;
      }

      if (!targetModel) {
        ctx.ui.notify("No model available.", "error");
        return;
      }

      // Inside Rex, run /btw as a child Pi in a floating layer instead of an
      // in-session block. Outside Rex, fall back to the in-session subagent.
      const rex = ctx.hasUI ? rexTarget() : undefined;
      if (rex) {
        try {
          await openBtwFloat(pi, rex, {
            cwd: ctx.cwd,
            task,
            provider: targetModel.provider,
            model: targetModel.id,
            thinkingLevel,
            conversationContext: buildBtwConversationContext(
              ctx.sessionManager.getEntries(),
              ctx.sessionManager.getLeafId(),
            ),
          });
        } catch (err) {
          ctx.ui.notify(
            `btw float failed: ${err instanceof Error ? err.message : String(err)}`,
            "error",
          );
        }
        return;
      }

      // Build tools
      const tools: NonNullable<AgentContext["tools"]> = [
        createReadTool(ctx.cwd),
        createBashTool(ctx.cwd),
        createEditTool(ctx.cwd),
        createWriteTool(ctx.cwd),
      ];

      const systemPrompt = ctx.getSystemPrompt();
      const apiKeyResolver = (provider: string) =>
        ctx.modelRegistry.getApiKeyForProvider(provider);

      // Serialize current conversation context for the subagent
      const conversationContext = buildBtwConversationContext(
        ctx.sessionManager.getEntries(),
        ctx.sessionManager.getLeafId(),
      );

      // Build enriched task with conversation context
      const taskWithContext = conversationContext
        ? `## Conversation Context\n\n${conversationContext}\n\n## Task or question (FOCUS SOLELY ON THIS)\n\n${task}`
        : task;

      // Unique widget key per invocation so multiple /btw's don't clobber each other
      const widgetKey = `btw-${++btwCounter}`;
      const controller = new AbortController();
      running.add(controller);
      const sessionEnded = () => controller.signal.aborted;

      // Show initial status widget
      const taskPreview = btwTaskPreview(task);
      ctx.ui.setWidget(widgetKey, [`⏳ btw: ${taskPreview}`], {
        placement: "aboveEditor",
      });

      // Fire and forget - run in background, update widget on progress
      runSubagent(
        systemPrompt,
        taskWithContext,
        tools,
        targetModel,
        thinkingLevel,
        apiKeyResolver,
        controller.signal, // aborted only by session_shutdown
        (progressResult) => {
          if (sessionEnded()) {
            return;
          }
          // Update widget with live tool call feed
          ctx.ui.setWidget(
            widgetKey,
            renderProgressPlainLines(task, progressResult),
            { placement: "aboveEditor" },
          );
        },
        // Stream through the model registry: pi-ai/compat's default stream
        // cannot see providers registered with pi.registerProvider().
        (model, context, options) =>
          ctx.modelRegistry.streamSimple(model, context, options),
      )
        .then(async (result) => {
          if (sessionEnded()) {
            return;
          }
          // Override result.task with the short user prompt (not the context-enriched one)
          result.task = task;

          // Send fully rendered result as a custom message in the chat.
          // Filtered out of LLM context by the context event handler above.
          // triggerTurn: false is critical - without it, sendMessage mid-stream
          // tries to start a new turn which corrupts conversation state.
          const icon = result.exitCode === 0 ? "✓" : "✗";
          pi.sendMessage(
            {
              customType: BTW_MESSAGE_TYPE,
              content: [{ type: "text", text: `[btw ${icon}] ${task}` }],
              display: true,
              details: { task, result } satisfies BtwMessageDetails,
            },
            { triggerTurn: false },
          );

          // If the agent is busy (tool call running), the custom message won't
          // render in chat until the turn ends.  Show the full rendered result
          // as a component widget so it appears immediately; remove once idle.
          if (!ctx.isIdle()) {
            ctx.ui.setWidget(
              widgetKey,
              (_tui, theme) => renderBtwResult(result, theme),
              { placement: "aboveEditor" },
            );
            // Wait for current turn to end - the steered custom message
            // renders at that point, so we can remove the widget.
            await new Promise<void>((resolve) => {
              pendingWidgetRemovals.set(widgetKey, resolve);
            });
            if (sessionEnded()) {
              return;
            }
          }
          ctx.ui.setWidget(widgetKey, undefined);
        })
        .catch((err: unknown) => {
          if (sessionEnded()) {
            return;
          }
          ctx.ui.setWidget(widgetKey, undefined);
          ctx.ui.notify(
            `btw failed: ${err instanceof Error ? err.message : String(err)}`,
            "error",
          );
        })
        .finally(() => running.delete(controller));

      // Command returns immediately - subagent runs in background
    },
  });
}
