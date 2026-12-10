# UI polish

You own the survey of an existing UI. Find what is broken, what moves badly, what should not move, and what should. Rank it, let the user pick, and hand the picks to `execute`. Never edit repository code here; fixes land through the Spec.

Read `../references/ui-skills.md` next to this file first. Each step below loads one installed UI skill by reading its `SKILL.md` and runs only the phases named here. Those phases do not edit source. Any harness, fixture, or recording a phase needs goes under `$TMPDIR/ui-polish/`, never in the repository.

1. Scope it. Take the user's screen, route, or component when named; otherwise the whole app. Find how to run the app and which surfaces exist. Read `DESIGN.md` at the repository root when it exists: its rules outrank a skill's defaults.
2. Subtract first, with `remove-animations` workflow steps 1–4 (recon, sweep, gate, hazards) and its Part 1 and Part 2 tables as proposals. Skip its Edit step. Removing first makes every later step smaller.
3. Survey the rest, sized as in the `investigation` Playbook step 2. The read-only passes (`improve-animations` audit, `find-animation-opportunities`, `emil-design-eng`, `mobile-native` by code) may go to blocking `explorer` subagents in one tool block, each told the skill path, the scope, and "read-only, findings only". Run passes that drive a browser in the main session. Open every cited location yourself before you use it.
   - `improve-animations`: its audit only. Write no `plans/` files.
   - `find-animation-opportunities`: missing motion, with purpose and exact values.
   - `break-ui`: Phase 1 (map the surface), then check the Phase 4 failure signatures by reading the code. A worst-case fixture, when you need one to observe, lives under `$TMPDIR/ui-polish/`, not in the app.
   - `fix-layout-shift`: Phases 1–4 (map, record on load, record after interaction, diagnose), with the recording script and output under `$TMPDIR/ui-polish/`. Skip its Fix and Prove phases.
   - `interrupt-ui`: steps 1–2 (list, interrupt) in a browser, findings only. Skip its Fix and Check steps.
   - `mobile-native`: when the UI runs on phones as a web app.
   - `emil-design-eng`: press states, tooltip timing, origins, and details no narrower skill covers.
   Observe before you claim: a screenshot, a recording, or a trace through the `web-browser` skill. Mark a finding you only read in code *from code*.
4. Merge the findings into one ranked table: `# | Kind (remove, fix, add, data, shift, mobile, detail) | Finding | Location | Fix with exact values | Evidence`. Rank feel-breaking issues and removals first, then broken layouts, then additions. Drop duplicates across skills.
5. Ask the user which rows to take, with one `ask` (all, a list of numbers, or none).
6. Stop at a plan for the picked rows: files to change, ordered units, the skill each unit loads to build (per the reference), and how each is verified, including `animation-performance` for any new or changed motion. When the user asked for the fixes, call the `tier` tool with tier 2 and reason `execute` first, then run the `execute` Playbook with that plan as `/execute <plan text>`. Otherwise stop and offer it.

To repeat this on a schedule, run it under `/goal` or `figure-it-out`; this Playbook covers one pass.

**Principles:** `subtract-before-you-add`, `prove-it-works`, `explain-the-number`, `guard-the-context-window`, `never-block-on-the-human`.

**Reply:** the scope, the ranked table with evidence, what you did not observe live, the rows the user picked, and the plan or the `execute` hand-off.
