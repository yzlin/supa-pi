# Eval design

Use this before you run a live model eval that decides whether to promote, trim, or reject a change to a prompt, skill, Playbook, rule, or model route. Scale it to the change: a mechanical fix needs no eval, and you use only the controls that could change the decision. The `benchmark-checklist.md` next to this file checks the number after the run; this file designs the run.

## Before you run

1. **Preregister.** Write down, before any run: the variants, the tasks, the checks, which runs you will exclude and why, and the promote rule (for example, "keep the longer text only if its median beats the shorter one by 2 points with no probe regressions"). Do not change them after you see results.
2. **Pair with a control.** Run the unmodified baseline on the same `(task, model, thinking)` cells as the variant. Each arm differs only in the text under test. `evals/paired-path/` builds arms from worktrees with an isolated `HOME`; reuse it when the change is harness prose.
3. **Add a negative control** when the edit could fire on unrelated work or bloat it: one task the change should not touch. A variant that changes that task's output or cost has a side effect.
4. **Ablate multi-part edits.** For a change with several clauses, run leave-one-out or a minimal subset, so a clause that does nothing does not ride along with one that works.
5. **Checks before judges.** Write deterministic checks first: tests, probe tests written only at scoring time, regexes over the report, paths touched. Write a 3–6 criterion rubric only for what a check cannot score. Never show either to the candidates.
6. **Pilot the baseline once.** If the baseline already passes every check, or fails every one, the task cannot show a difference. Fix the task before you scale up.

## Blinding

- Use project-shaped names for directories, branches, and slugs. Never name the variant, the experiment, or the other arm.
- Do not tell a candidate that other candidates exist, and give it no access to git history, sibling worktrees, or other runs.
- A judge sees outputs by sanitized label only, never a model or arm name. One judge scores both arms in one pass, on one scale.
- For pairwise judging, run twice with A and B swapped. Count an order flip as a tie. Check whether winners are simply longer (verbosity bias).
- Prefer a judge model from a different vendor than the candidates. Skip the judge when the deterministic checks decide the outcome.

## Run

- Run at least 2 independent trials per cell when variance could flip the verdict, alternating arms. Report the spread, or `pass^k` (passed every one of k trials). A gap inside the spread is inconclusive.
- Live model runs need user approval of the run count and cost, per `benchmark-checklist.md` question 5.

## Audit the transcripts

- Read each run's session file, not the candidate's self-report. Confirm the variant arm opened the text under test, and the control did not read sibling arms, git history, or other runs. A file in the system prompt is not a file the agent opened.
- When runs drop out or do not follow the setup, report totals over all assigned runs first, then any slice that excludes them.
- Read every output yourself end to end. When the judge disagrees with you, the rubric is unclear or the judge is biased; say which.
- When the output is prose or judgment a person reads, give the user blinded baseline-versus-variant pairs to judge.

## Report

Lead with the decision: promote, trim, or reject. Then give the preregistered rule, the variants, the checks and rubric, per-arm results with run count and spread, the judge verdict if one ran, any blinding or contamination defects, and the blinded pairs when prose quality matters. Write it per the `plain-report` skill.

## Attribution

Adapted from the controls Lauren Tan added to the MIT-licensed [pstack `poteto-mode` Eval Playbook](https://github.com/cursor/plugins/tree/main/pstack) at `cursor/plugins` commit `aa9d1df`. Rewritten for Pi.
