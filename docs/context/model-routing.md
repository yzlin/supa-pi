---
summary: "Repository model-routing snapshot and source-of-truth pointers; not live settings or model-quality evidence."
read_when:
  - "Checking current first-run, agent, review, eval, or Fast Mode model routes."
---

# Model routing in this repository

These are repository defaults, not the effective settings of a running Pi session. `setup.sh` creates settings only when absent; existing live settings, per-invocation choices, and saved review configuration may differ. Follow the linked source when a route changes.

| Route | Repository default | Source |
| --- | --- | --- |
| First-run main session | `claude-code/claude-opus-5-6`, `high` | [`setup.sh`](../../setup.sh) |
| Direct executor agent | `claude-code/claude-opus-5-6`, `high` | [`agents/executor.md`](../../agents/executor.md) |
| Direct explorer agent | `claude-code/claude-sonnet-5-6`, `low` | [`agents/explorer.md`](../../agents/explorer.md) |
| Prompt-eval CLI | `claude-code/claude-opus-5-6`, `high` | [`cli.ts`](../../evals/prompt-optimization/cli.ts) |

Other direct agent defaults live in their [`agents/` frontmatter](../../agents/). `/review` uses each reviewer and verifier agent's own model unless the user names models in the request; `~/.pi/agent/review.json` is no longer read.

All direct agent defaults use the `claude-code` provider from the `pi-claude-code` package. `setup.sh` installs it and creates `subagent.json` with the `claude-code` providerExtensions entry when absent. It needs a Claude subscription and the authenticated `claude` CLI. Without the provider, `subagent` and `/execute` delegation fail with `Unknown model`.

On 2026-12-22 the pins moved from Opus 5.5 and Sonnet 5.5 to 5.6, by user decision. No quality comparison between the versions was run. [Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) was applied as follows:

- **Adopted:** the plan-first progress-update text (`extensions/core-prompt/prompt.md`), short replies in complete sentences instead of dropped grammar (`AGENTS.global.md`), and the slow-command reminder (`extensions/slow-command.ts`).
- **Not adopted:** the check-in text, because the guide says it makes the model less likely to follow system prompt and tool rules, which the harness gates rely on. The research, full-detail, word-limit, calculation, bullet, and visual texts are for problems nobody has reported here.
- **Already covered:** `pi-claude-code` uses the 1-hour cache and sends prompt and tool changes as later system messages, and Pi 1.11 compaction summaries use the model's output limit.
- **Open:** the guide says to start at `medium` effort and compare levels. The defaults stay at `high`, unmeasured on 5.6.

[Fast Mode](../../extensions/fast/README.md) recognizes GPT-6 Sol, Luna, Astra, and GPT-6.1 Sol through its [built-in allowlist](../../extensions/fast/index.ts), but remains a separate user-enabled choice. Successful priority-injected Sol/Luna requests did not expose the actual response tier in Pi CLI JSON; allowlisting does not prove Fast-tier fulfillment.

The [GPT-5.6 optimization note](gpt-5.6-harness-optimization.md) preserves dated reasoning and service-tier benchmarks; the [GPT-6 Astra readiness note](gpt-6-astra-harness-readiness.md) preserves its historical approvals and comparison evidence. Neither establishes comparative performance for the GPT-6 Sol or GPT-6 Luna routes above, or covers the `claude-code` defaults.
