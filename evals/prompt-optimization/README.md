# Prompt optimization evals

Offline-preview and live-model benchmarks for SupaPi prompt, model, reasoning-effort, and service-tier comparisons. Prompt mode compares the captured `HEAD` prompt bytes with the working tree; model, reasoning, and service-tier modes hold working-tree prompt bytes fixed. The harness never checks out, stashes, or resets files.

## Run

Live authentication uses Pi's normal auth store or provider environment variables. Dry runs do not create a model runtime, access credentials, call a provider, copy fixtures, or write artifacts.

```bash
# Safe offline preview
SUPA_PI_EVAL_FORBID_LIVE=1 bun run eval:prompts -- --dry-run --thinking high --candidate-thinking medium --case explore-root-cause --repetitions 3

# Full prompt corpus (live; request approval first)
bun run eval:prompts

# Compare exact models
bun run eval:prompts -- --model openai-codex/gpt-5.6-sol --candidate-model openai-codex/gpt-6-astra --thinking high --repetitions 3

# Use a model from an extension-registered provider (for example Claude Code)
bun run eval:prompts -- --extension ../pi-claude-code --model claude-code/claude-opus-5-5 --case architecture-narrow-scope --repetitions 2

# Compare service tiers
bun run eval:prompts -- --compare-service-tier --thinking high --case core-orchestration --repetitions 4
```

Use `bun run eval:prompts -- --help` for all options. Do not run live commands without explicit approval of the case set, repetitions, and turn limit. A run is one case × repetition × arm trajectory; `--max-turns` bounds model-response turns, not transport attempts. Provider quota and cost are unknown. The CLI prints its planned call count before starting.

## Comparisons

- **Prompt mode:** baseline is the exact captured `HEAD` file and candidate is the working-tree file.
- **Model mode:** both requested models use identical working-tree prompts and reasoning effort.
- **Reasoning mode:** both arms use identical working-tree prompts and model; only the requested thinking level differs.
- **Service-tier mode:** both arms use identical prompts, model, and reasoning effort; only the requested default/priority tier differs. Repetitions must be even to balance order.

Every arm runs in a fresh temporary fixture copy and a fresh session. File tools are confined to that workspace and arbitrary shell commands are blocked by the fixture harness. Prompt, task, tool, and fixture data exposed to a live model are sent to that provider.

## Corpus and scoring

The committed corpus covers explanation, focused fixes, multi-file implementation, exploration, review, web research, orchestration, and diagnosis. The evals measure deterministic prompt behavior; they do not replace main-session code verification or establish production correctness.

`AGENTS.global.md` cases compose a layered prompt: the eval base, the varied global AGENTS text, the working-tree core prompt, and the working-tree `plain-report` skill body, preloaded. Only the global AGENTS layer differs between arms.

A case may set `history`: user and assistant text turns, alternating and ending with assistant. The runner inserts them before the task and attributes assistant turns to the evaluated model.

Command-prompt cases (`skills/supapi-mode/playbooks/improve-codebase-architecture.md`) compose the eval base, the working-tree core prompt, and the varied command prompt. Only the command prompt differs between arms. The two `architecture-*` cases moved from the retired extension command on 2026-12-06; they keep only the delegation and workspace-unchanged checks, because the Playbook puts candidates in an HTML report. Their scores are not comparable with runs from before that date.

Cases that enable the stub `Agent` tool may set `agentResponse`: the fixed worker report that tool returns. Without it, the tool returns the default math-defect report. Paired broad/narrow cases then score whether the prompt delegates only when scope justifies it.

Checks score independent `task`, `tests`, `evidence`, and `quality` domains. The `plainReport` check scores the final output with `evals/plain-report/lint.ts`; it passes at the 80% clean-sentence target with no `telegraph` warning. Supported checks include output and file assertions, tool-call ordering/counts, approval gates, and workspace immutability. Efficiency metrics are reported separately, and no LLM judge is used.

## Artifacts

Live runs write ignored artifacts below; dry runs write none:

```text
.pi/evals/<timestamp>-<head>/
  manifest.json
  summary.json
  summary.md
  prompts/{baseline,candidate}/...
  runs/<case>-<variant>-r<repetition>.json
```

Artifacts pin the captured `HEAD`, candidate diff, corpus, prompt hashes, comparison arms, selected cases, model, reasoning, service tier, repetitions, and limits. They exclude credentials, provider headers, environment values, and hidden reasoning. Interpret deltas as candidate minus baseline; positive score/pass deltas are better, while negative latency/token/cost deltas are better.

## Reading a pass-rate delta

Runs are paired by case and repetition (`stats.ts`). The summary reports the paired pass-rate delta with a 95% case-clustered bootstrap interval. It resamples whole cases, because repetitions of one case are correlated. The summary also counts improved and regressed pairs, and pass^k: the cases where every repetition passed, per arm. `summary.json` stores these under `paired`, overall and per case.

- If the interval includes 0, report "no measurable difference". Do not keep a candidate on that delta.
- A flat delta can hide trades. Read the regressed-pair count and the per-case column before you keep a candidate.
- Dry runs and live runs print a worst-case detection floor of `1.96 / sqrt(cases)`. For 72 cases it is ±23.1 pp. Real runs with few discordant pairs resolve finer, but an effect below the floor needs more cases, not more repetitions of the same cases.
- When you try several candidates and keep the best, confirm the winner in a fresh run before you report it.
- When you try several candidates and keep the best, confirm the winner in a fresh run before you report it.

## Dev and test splits

Every case has `split: "dev"` or `split: "test"`. The split is about half per workload, and a `-history` case stays in the same split as its sibling. `--split dev|test|all` selects cases (default `all`; it cannot be combined with `--case`). A split run is partial, so it skips the changed-prompt coverage check.

- Tune candidates on `--split dev`. Report the result that decides keep or revert from one `--split test` run.
- Do not tune on test cases. If a test result changes the candidate, the next report needs fresh cases.
- The test split has 33 cases, so its worst-case floor is ±34.1 pp. Only large effects are visible on test alone.

## Develop

```bash
bun run eval:prompts:test
bun test
bun run check
```
