# Bug fix

You own the fix and its proof. Every shipped line traces to runtime evidence. A change that "might help" is a hypothesis, not a fix.

**Diagnosis-only mode.** On `/diagnose`, or a request to diagnose a failure or prove its root cause with no request to fix it, load the `diagnose` skill before step 1 and follow it as canonical from its anchor through its report. Skip steps 3–8 unless the skill's fix gate authorizes a fix; then run its section 6 and steps 6–8 here.

For a UI or motion symptom (jank, a jump, a sticky hover, a gesture that fights the finger), read `../references/ui-skills.md` next to this file before step 1 and load the skill it names for that symptom. At T2, name the skill in the Spec's units, because `execute` does not read the reference.

1. Reproduce the defect yourself on the surface where it was reported. Reach it the way the verify map's `## Run` and `## Entry points` say (the `supapi-mode` Shared rules); use existing tests, commands, or the `web-browser` skill for web UI. Record the exact command and failing output. If it will not reproduce, tighten conditions or report what is missing. Any instrumentation is a probe: load the `diagnose` skill first and follow its probe rules; outside `/diagnose`, ask once before the first probe.
2. Find the root cause. List candidate causes, then rule them out with runtime evidence until one survives. Seed the candidates by learning how the affected code works, sized as in the `investigation` Playbook step 2; for a regression, ask why it is shaped that way with the `why` skill. When the cause stays unclear or disputed, load the `diagnose` skill and follow it as canonical for the rest of diagnosis. Outside `/diagnose`, ask once before the first probe, as the skill says.
   If the user asked only why it fails, and did not ask for a fix, stop here: report the root cause with its runtime evidence, and make no fix edits unless the `diagnose` skill ran and its fix gate authorizes one. After escalation, the skill may add temporary probes after the consent ask and removes them before its report.
   When the user asked you to fix the bug and you escalated, that request counts as the explicit diagnosis-and-fix request for the skill's fix gate: after `Diagnosis: Proven`, disclose the scope and test plan, then fix without a second ask. The skill's section 6 replaces steps 3–5 here; steps 6–7 still run.
3. Write a failing regression test at an honest seam first when one exists, per the `tdd-workflow` skill. Skip it when the seam is expensive, integration-heavy, or unclear, and say why. When a property-based test found the bug, its shrunk counterexample is the repro: keep it as a fixed example test next to the property.
4. Apply the smallest fix at the first place the system went wrong. A guard is a fix only when the state it handles is legitimate.
5. Verify on the same surface: the original repro now passes, the regression test passes, and targeted checks pass. "Inconclusive" or a different surface is not a pass.
6. Run the check command from the verify map.
7. Run the review gate from the `supapi-mode` Shared rules.
8. If the user asked for a PR, run the `opening-a-pr` Playbook.

**Principles:** `fix-root-causes`, `attack-the-premise`, `prove-it-works`, `test-behavior-not-implementation`, `encode-lessons-in-structure`.

**Reply:** what was broken, the root cause, the fix, and failing-then-passing output. When the `diagnose` skill ran, start with its `Diagnosis:` and `Fix:` lines and the evidence it requires. End with one visual of what you changed: apply the `showing-me` skill to the diff and pick the smallest useful view.
