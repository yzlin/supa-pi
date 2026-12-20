---
summary: "Rules agents keep breaking, each paired with what enforces it: a tool refusal, a test, a lint, or prose only."
read_when:
  - "Running the correct Playbook or /correct."
  - "Adding, weakening, or deleting a contract test, loader test, or tool refusal."
  - "A user corrects the same agent mistake a second time."
---

# Enforced rules

One row per rule. **Enforced by** names the file that fails when the rule breaks, or says `prose only`. **Level** is the rung of the `correct` Playbook ladder (`skills/supapi-mode/playbooks/correct.md` step 2): `code:` for bad code or text written into the repository, `action:` for a bad tool call or a skipped step. A `prose` rule that the user corrects again has repeated: fix it at a higher level per that Playbook. Delete a row once its mistake cannot happen.

`extensions/skills/enforced-rules-contract.test.ts` checks that every enforcing file named here exists and that every Level is a ladder rung.

| Rule | Enforced by | Level |
| --- | --- | --- |
| Prompt template frontmatter parses, so Pi does not skip a prompt silently | `extensions/skills/prompt-templates-load.test.ts` | code: check |
| Spec log writes need an accepted Spec | `extensions/spec-log/index.ts` (`block requires an accepted Spec`), `extensions/spec-log/index.test.ts` | action: typed-tool refusal |
| A pre-P4 Spec log cannot be resumed or written | `extensions/spec-log/spec.ts` (`LegacySpecLogError`), `extensions/spec-log/index.test.ts` | action: typed-tool refusal |
| Parents read a child's report from the tool result, not `structuredContent` | `extensions/subagent/index.test.ts` (behavior); `extensions/skills/execute-contract.test.ts`, `extensions/skills/review-contract.test.ts` (wording) | code: behavior test |
| A capped report is omitted, never sent as cut JSON | `extensions/subagent/index.test.ts` | code: behavior test |
| Command aliases open the listed skill location instead of searching | `extensions/skills/review-contract.test.ts` | code: check |
| Every Principle a Playbook cites exists | `extensions/skills/principles-contract.test.ts` | code: check |
| Agent-loaded text carries no credit lines; upstream credits live in `CREDITS.md` | `extensions/skills/credits-contract.test.ts` | code: check |
| Every Playbook in the triage kind table has a file, and every Playbook file except `triage` has a row | `extensions/skills/supapi-mode-contract.test.ts` | code: check |
| Review adds no specialist the path table does not match | `evals/paired-path/` `no-extra-specialist` (behavior, live runs only); `extensions/skills/review-contract.test.ts` checks the wording only | action: eval or session detector |
| An extension source file never imports a sibling extension (own files and `extensions/shared/` only) | `extensions/extension-boundaries.test.ts` | code: check |
| Every relative markdown link in agent-facing docs resolves | `extensions/skills/agent-doc-links-contract.test.ts` | code: check |
| Delete with `trash`, never `rm` | `AGENTS.global.md` | action: prose |
| Edit files with the `edit` tool, not Python or ad-hoc scripts | `AGENTS.global.md`; `extensions/skills/global-scope-contract.test.ts` checks the line is present, not obeyed | action: prose |
| A triaged turn declares its tier (the `tier` tool, or a `Tier:` text line) before the first edit, write, or executor call; at T2, no work outside `.pi/specs/` before a successful `spec_log` `accept` | `extensions/tier-guard.ts`, `extensions/tier-guard.test.ts` | action: typed-tool refusal |
| A triaged turn whose first tier is T2 or T3 runs an `ask` (the `Issue:` confirmation; a cancelled one counts) or passes `skipConfirm` on a `tier` call before any edit, write, or executor call, Spec writes included; the `execute` kind and an escalation from a lower first tier are exempt | `extensions/tier-guard.ts`, `extensions/tier-guard.test.ts` | action: typed-tool refusal |
| Remove a git worktree with `trash` then `git worktree prune`, never `git worktree remove` | `extensions/worktree-guard.ts`, `extensions/worktree-guard.test.ts` | action: shell-command refusal |
| Add no lint or type suppression, and no test skip or focus marker, without a reason on the same line (`allow-suppression: <reason>`, or the tool's own form: `-- <reason>` for eslint/oxlint, `<rule>: <reason>` for biome, a reason argument for pytest, unittest, Go, Rust, JUnit, and XCTest skips) | `extensions/suppression-guard.ts`, `extensions/suppression-guard.test.ts` | action: typed-tool refusal |
| Do not weaken an existing test (delete, skip, loosen, re-expect, or mock it) unless the Spec or change intent names it | `agents/dc-verifier.md` (Finish audit from the base snapshot), `skills/review-orchestration/lenses/code.md`, `agents/executor.md`; `extensions/skills/execute-contract.test.ts` and `extensions/skills/review-contract.test.ts` check the wording only | action: prose |
| An `ask` option must not point at numbered items the user has not seen | `extensions/ask/item-references.ts` (`ask refused: options refer to numbered items`), `extensions/ask/item-references.test.ts` | action: typed-tool refusal |
| An `ask` call's own reply must show visible text (or option previews); thinking-only replies open with that thinking shown as context | `extensions/ask/visible-context.ts` (`ask refused: this reply has no visible text`), `extensions/ask/visible-context.test.ts` | action: typed-tool refusal |
