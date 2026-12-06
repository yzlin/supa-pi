# Diagnose extension

Registers `/diagnose` for disciplined debugging in pi.

- `/diagnose <request>` sends a concise packet that opens the `bug-fix` Playbook in diagnosis-only mode (after a tier-1 `tier` call) and loads the `diagnose` skill, for the supplied bug or performance regression.
- `/diagnose` sends the same packet for `current session`.

The strict Diagnose protocol is no longer command-only. The `bug-fix` Playbook loads it on `/diagnose`, on a plain request to diagnose a failure or prove its root cause, or when its own root-cause pass leaves the cause unclear; the separate diagnose Playbook was removed on 2026-12-07. `/diagnose` authorizes reversible, behavior-neutral temporary probes within its requested diagnosis scope without a second consent question; the other routes ask once before the first probe. Risky, destructive, external, behavior-changing, inaccessible-state, or materially out-of-scope actions still require separate approval.

The canonical workflow lives in `../../skills/diagnose/SKILL.md`. It is evidence-first: causal reasoning requires one already-run, red-capable feedback-loop command; the human-in-the-loop fallback collects a redacted observation across agent/user turns, derives one concrete path from a validated run ID in a private handoff directory, passes that path literally to Pi `write`, invokes the noninteractive script with the run ID, and removes the handoff after consumption. Plain `/diagnose` and diagnosis-only requests do not authorize a fix. An explicit diagnosis-and-fix request authorizes only a bounded local remedy after `Diagnosis: Proven`, with the disclosed scope and test plan; other Proven paths retain the explicit single-select approval gate. Causal proof, targeted revalidation, and probe cleanup remain required.

## Attribution

The canonical skill is adapted from:

- Matt Pocock's earlier `diagnose` skill, MIT, pinned before its rename at commit `694fa30311e02c2639942308513555e61ee84a6f`: https://github.com/mattpocock/skills/blob/694fa30311e02c2639942308513555e61ee84a6f/skills/engineering/diagnose/SKILL.md
- Matt Pocock's current `diagnosing-bugs` successor, MIT, reviewed at commit `84fdeffd12f2ee307994d1eb6feb48173b6e0502`: https://github.com/mattpocock/skills/tree/84fdeffd12f2ee307994d1eb6feb48173b6e0502/skills/engineering/diagnosing-bugs
- LegendApp's `diagnose` skill, MIT: https://github.com/LegendApp/legend-skills/tree/main/diagnose (source reviewed at commit `5a4be517989496d0bc59520a93976360dd1bff51`)
