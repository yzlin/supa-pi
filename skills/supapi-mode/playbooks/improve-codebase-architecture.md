# Improve codebase architecture

You own the survey. Find **deepening opportunities**: refactors that turn shallow Modules into deep ones, for testability and AI-navigability. Show them as a visual report, then grill through the one the user picks. Never edit repository code; the refactor happens later through the normal build flow.

Load the `codebase-design` skill first. Use its vocabulary exactly (**Module**, **Interface**, **Implementation**, **Depth**, **Seam**, **Adapter**, **Leverage**, **Locality**) and its principles: the deletion test, "the Interface is the test surface", and "one Adapter = hypothetical Seam, two = real". Do not drift into "component", "service", "API", or "boundary". The domain glossary in `CONTEXT.md` names good Seams; ADRs in `docs/adr/` record decisions this run should not re-litigate.

1. Load context. Read `CONTEXT.md`, the `CONTEXT-MAP.md` entries for the area, and the ADRs in `docs/adr/` that touch it, before you look at code. Note any that are missing in the reply; do not block on them.
2. Scope before you scan (YAGNI). A deepening pays off by making future changes easier, so weight the code that changes. If the user named a direction (a Module, a subsystem, a pain point), take it. Otherwise read a good stretch of `git log --oneline --name-only` and let the hot spots, the paths that keep coming up, pull attention first. If changes are scattered with no hot spot, widen the net.
3. Explore, sized as in the `investigation` Playbook step 2. A narrow scope that direct reads can cover stays in the main session. A broad scope (no direction and no clear hot spot, or several unfamiliar Modules) gets blocking `subagent({agent: "explorer", task})` calls on disjoint slices in one tool block. Each task is self-contained: the scope, the context paths from step 1, read-only and no artifacts, and the questions below. Await every report, then open each cited location yourself before you use it. If delegation is unavailable for a broad scope, report the blocker and stop. Explore organically and note friction:
   - Where does understanding one concept require bouncing between many small Modules?
   - Where are Modules shallow, with an Interface nearly as complex as the Implementation?
   - Where were pure functions extracted for testability while the real bugs hide in how they are called (no Locality)?
   - Where do tightly coupled Modules leak across their Seams?
   - Which parts are untested, or hard to test through their current Interface?
4. Apply the deletion test to every suspect: would deleting it concentrate complexity, or just move it? Keep only candidates where it concentrates. A complexity candidate names the exact location, the mechanism to cut, its replacement or `none`, and the evidence that required contracts stay supported. Keep safety findings.
5. Write the report per `../references/architecture-html-report.md`: one self-contained file at `$TMPDIR/architecture-review-<timestamp>.html` (fall back to `/tmp`), never in the repository. Open it with `open <path>` on macOS or `xdg-open <path>` on Linux, and give the absolute path. Each candidate card has Files, Problem, Solution, Benefits in Locality and Leverage terms with the test gain, a before/after diagram, and a strength badge (`Strong`, `Worth exploring`, `Speculative`). End with a Top recommendation. Use `CONTEXT.md` nouns: "the Spec log Module", not "the FooHandler" or "the Spec service".
   ADR conflicts: surface a candidate that contradicts an ADR only when the friction is real enough to reopen it, and mark the card `contradicts ADR-NNNN, but worth reopening because …`. Do not list every refactor an ADR forbids.
6. Do not propose Interfaces yet. Show a short ranked summary in chat (name, strength, one line each), then ask with `ask`: "Which of these would you like to explore?"
7. When the user picks a candidate, load the `grilling` and `domain-modeling` skills and walk the decision tree: constraints, dependencies (classify each per the `codebase-design` DEEPENING.md categories), the shape of the deepened Module, what sits behind the Seam, and which tests survive.
8. Persist decisions as they crystallize through the `context-docs` skill, which owns every durable write; hand it the completed `domain-modeling` packet. Ask before each write.
   - A deepened Module named after a concept not in `CONTEXT.md`: add the term.
   - A fuzzy term sharpened in the conversation: update `CONTEXT.md` there.
   - The user rejects the candidate with a load-bearing reason: offer an ADR, framed as "Want me to record this as an ADR so future architecture reviews don't re-suggest it?" Offer it only when a future run would need the reason; skip ephemeral ones ("not now") and self-evident ones. `context-docs` applies the ADR-candidacy test.
9. To explore alternative Interfaces for the deepened Module, follow design-it-twice in the `codebase-design` skill.
10. Stop at an implementation plan: chosen Module and Interface direction, files to change, ordered steps, the test surface, risks, and the `CONTEXT.md` or ADR updates made or still open. Do not implement; the plan routes to `refactoring` or `feature` in a later request.

**Principles:** `subtract-before-you-add`, `minimize-reader-load`, `redesign-from-first-principles`, `guard-the-context-window`, `attack-the-premise`.

**Reply:** missing context, the report path and ranked summary, then the candidate question. After grilling: the decisions, the context-docs writes made, and the implementation plan.
