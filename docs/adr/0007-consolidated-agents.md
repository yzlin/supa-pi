---
summary: "agents/ keeps only roles with a code-enforced boundary: executor, explorer, reviewer, review-verifier, dc-verifier. Review focus lives in lens files next to the calling skill; web research is an explorer job."
read_when:
  - "Adding, merging, or removing an agent under agents/."
  - "Moving review focus, research method, or report format between agents and skills."
  - "Changing /review lens selection, the Spec review dispatch, or /research dispatch."
---

# ADR 0007: Consolidated agents

- Status: Accepted (2026-12-07)
- Date: 2026-12-07
- Deciders: Ethan
- Supersedes: none
- Superseded by: none

## Context

`agents/` had 10 roles. After ADR 0005, Playbooks, Principles, and skills own the workflow, so a role adds value only when it enforces something in code. Six roles differed from another role only in prompt text:

- `code-reviewer`, `security-reviewer`, `database-reviewer`, and `performance-reviewer` had the same tools, model, and report schema. Each repeated the same structured-output section and most of one callout list. Only `review-orchestration` called them.
- `spec-reviewer` was read-only and already took its focus from a `Focus:` task line.
- `researcher` was a read-only explorer with web tools and a brief format.

pstack (`cursor/plugins` `pstack/agents/`, checked 2026-12-07) ships two agents: `poteto-agent`, a general delegate that reads the mode skill first, and `comment-sicko`, a narrow reviewer persona. Its `interrogate` review skill starts general-purpose children and puts the focus in the task.

## Decision

- Keep a role only for a code-enforced boundary: a tool set, disallowed tools, a report schema, or a hook that matches its name (`tier-guard` matches `executor`).
- Five roles remain: `executor`, `explorer`, `reviewer`, `review-verifier` (ADR 0004), and `dc-verifier` (ADR 0006).
- `reviewer` is a generic read-only role. The task's first line is `Lens: <name> (<path>)`. Lens files carry the old agents' focus, priorities, and callouts: `skills/review-orchestration/lenses/{code,security,database,performance}.md` and `skills/supapi-mode/lenses/spec.md`. The structured-output rules are written once, in `agents/reviewer.md`. The reviewer schema's `reviewer` enum holds the lens names.
- `explorer` gains `web_search`, `fetch_content`, and `get_search_content` and a short web-research method. It stays read-only. `/research` and the investigation Playbook dispatch it with `model: "claude-code/claude-opus-5-5"` (`claude-opus-5-6` since 2026-12-22). The research brief format lives in `extensions/research/prompt.md`. When the user asks for a file, main writes it.
- Paired-path check IDs `security-reviewer-ran` and `no-extra-specialist` keep their names so run history stays comparable. The scorer maps both the new `reviewer` + `Lens:` calls and the old `<lens>-reviewer` agents to lens names.

## Consequences

- Spec review gains `bash`, because `reviewer` has it. The role text forbids edits, but the tool list no longer enforces read-only file access for Spec review. Accepted by user decision.
- `performance-reviewer` ran at `medium` thinking. All lenses now run at the role's `high`.
- Prompt-optimization review cases vary the lens file and compose it with the working-tree `agents/reviewer.md`. The `reviewer-role` case varies `agents/reviewer.md` and composes it with the working-tree `code` lens, so a role edit is measurable and does not fail the coverage check.
- The review quality of the merged role is measured by one live paired-path run (`review-seeded-bugs`), not by a full comparison.

## Alternatives

- Merge the four code reviewers only (10 → 7). Leaves two prompt-only roles. Rejected.
- One read-only `checker` for reviewers and both verifiers (10 → 3). Weakens the separation that ADRs 0004 and 0006 rely on. Rejected.
