# Feature

You own the design and its proof. Name the data shape before you write logic.

When the work touches UI or motion, read `../references/ui-skills.md` next to this file; it names the skill each step below loads. At T2, name those build and verify skills in the Spec's units and Done Criteria, because `execute` does not read the reference.

1. Learn the affected subsystem: read the code, its tests, and the docs the context map routes you to. Keep the reading sized as in the `investigation` Playbook step 2.
2. Name the data shape and its organizing structure: a state machine over scattered booleans, a table over branching, a typed model over repeated shape assumptions.
3. When the shape crosses a function or module boundary, sketch types, signatures, and module layout before implementation. Compare two or three shapes when no precedent exists in the codebase.
4. Name the artifact that will prove the feature works, from the verify map's `## Evidence` and `## Entry points` for this area (the `supapi-mode` Shared rules); step 6 produces it.
5. Build per the Unit loop in the `supapi-mode` Shared rules, naming shared state as you split the units; add tests for observable behavior per the `tdd-workflow` skill.
6. Verify on the real surface: run the feature the way the verify map's `## Run` and `## Entry points` say, produce the step 4 artifact, read the actual output, and inspect the diff. Then run the check command from the verify map.
7. Update docs when behavior or an API changes.
8. Run the review gate from the `supapi-mode` Shared rules.
9. If the user asked for a PR, run the `opening-a-pr` Playbook.

**Principles:** `model-the-domain`, `foundational-thinking`, `type-system-discipline`, `boundary-discipline`, `search-first`, `sequence-verifiable-units`, `test-behavior-not-implementation`, `redesign-from-first-principles`, `make-operations-idempotent`, `separate-before-serializing-shared-state`.

**Reply:** what you built, the shape you chose and why, the step 4 artifact and other verification evidence, and open decisions. Use a table for design alternatives. End with one visual of what you changed: apply the `showing-me` skill to the diff and pick the smallest useful view.
