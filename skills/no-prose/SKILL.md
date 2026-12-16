---
name: no-prose
description: "Audit agent-facing prose top-down: delete what code already enforces, turn enforceable rules into checks, and prune what is left by a preregistered ablation eval. Use for /no-prose. Use /correct to start from repeated mistakes instead."
---

# No prose

Audit the agent-facing text in scope. Delete what code or an existing check already enforces, turn each rule a machine can check into a check, and keep only prose that earns its place in an ablation eval.

`/correct` and `/no-prose` split the work. The `correct` Playbook starts from repeated agent mistakes and encodes a fix for each. This skill starts from the text that exists and removes what does not earn its tokens.

## Scope

- Take the paths after `/no-prose`. With no path, use the repository root.
- Agent-facing text here means: every `AGENTS.md` and `CLAUDE.md`, `.cursor/rules/**`, `.agents/**`, `.claude/**`, `CONTEXT.md`, `CONTEXT-MAP.md`, `docs/context/**`, and local `skills/**`, `prompts/**`, `rules/**`, and `agents/**`.
- In the SupaPi harness repo, also `AGENTS.global.md` and `extensions/core-prompt/prompt.md`.
- "The check command" is the `## Check` entry of the repository's verify map, per the `supapi-mode` Shared rules.
- Before editing, run `git status --porcelain --untracked-files=all` and the check command. Record both. If the check already fails, stop and report it.

## 1. Inventory and classify

List every file in scope with its byte size, and the total. Classify each claim, not each file:

- **Restates:** code, types, package scripts, a lint, or an existing test already makes it true.
- **Enforceable:** a check could fail when it is broken.
- **Judgment:** no check can catch it.

Read `docs/context/enforced-rules.md` first; a rule with a row there already has an owner. When it is missing, create it with the ledger shape from the `context-docs` skill.

## 2. Enforce first, then delete

Apply the `encode-lessons-in-structure` Principle before you ablate anything.

1. Delete each restating claim. Name the code or check that makes it true.
2. For each enforceable claim, add the check at the highest rung of the `correct` Playbook ladder (`playbooks/correct.md` step 2 in the `supapi-mode` skill directory) that works. Show the check fail on a real violation, then delete the prose it replaces. Never leave the prose beside the check. Add or update the row in `docs/context/enforced-rules.md`.
3. A contract test that only checks a sentence is present is prose, not a check (the `correct` Playbook says why). Deleting a pinned sentence means updating its test in the same change; deleting the test is a `/prune-tests` decision.
4. Keep operational, security, and safety rules (deletes with `trash`, push scope, consent gates) until real enforcing code exists and you have run it. Never delete one because of a check you only sketched.
5. Move judgment calls that apply to one kind of task out of always-loaded files (`AGENTS.md`, the core prompt) into the skill, Playbook, or rule that loads for that task.

If no prose survives step 2, or the scope is one short file whose survivors are short safety or policy rules, stop and report. When the user asked only for an audit, end with the surviving prose and a pointer to step 3; do not write out an unrun eval.

## 3. Ablate the surviving prose

Ask before you run: live model runs cost money and need user approval of the run count. Design the eval per `skills/performance-optimization/references/eval-design.md`.

1. Pick 1 or 2 real tasks from this repository that the text under test should affect, each with deterministic checks.
2. Preregister the prune rule before any run.
3. Run at least 3 fresh isolated trials per arm, on worktrees that differ only in the text under test:
   - **A:** the full current text.
   - **B:** the text with the surviving prose removed.
   - **C:** minimal root instructions only, when the scope is a whole file or skill.
   In the SupaPi harness repo, `evals/paired-path/` builds arms like this from worktrees with an isolated `HOME`. Elsewhere, build the arms by hand as worktrees, or stop at the audit report and say why.
4. Audit each run's session file per that reference: which files it opened, and any read of another arm, git history, or another run.
5. Score with the deterministic checks first, then a blinded judge only for what they cannot score.

## 4. Report and prune by the rule

1. Report per arm: median, spread, check pass rate, and bytes before and after.
2. List every file in scope that no run opened, every blinding or contamination defect, and each case where the text helped or hurt.
3. Delete every piece of text that fails the preregistered rule. Do not argue for keeping text that missed it.
4. Turn each failure that repeats across trials into a check, not new prose.
5. Run the check command again and record `git status --porcelain --untracked-files=all`.

Write the report in Plain report style per the `plain-report` skill.

**Principles:** `encode-lessons-in-structure`, `subtract-before-you-add`, `explain-the-number`, `prove-it-works`.
