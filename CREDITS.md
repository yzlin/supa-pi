# Credits

Source and license notices for adapted material. Agent-loaded text (skills, Playbooks, references, Principles, rules, agents, prompts) carries no credit lines; they live here. Retained upstream license files stay next to the code: `rules/principles/LICENSE.upstream`, `skills/prune-tests/LICENSE.upstream`, `extensions/subagent/LICENSE.upstream`.

## Lauren Tan — pstack (MIT)

Source: [cursor/plugins `pstack`](https://github.com/cursor/plugins/tree/main/pstack). Copyright (c) 2026 Lauren Tan; notice retained in `rules/principles/LICENSE.upstream`.

- `skills/supapi-mode/SKILL.md`: the hub, Playbook, and fallback shape is adapted from pstack `poteto-mode`. Playbook text is rewritten for Pi.
- `skills/supapi-mode/playbooks/correct.md`: adapted from pstack `correct`. The rule table moves from the agent instruction file to `docs/context/enforced-rules.md`, with a one-line pointer in `AGENTS.global.md`; the single ladder splits into code and action ladders; rewritten for Pi.
- `skills/supapi-mode/playbooks/fix-review-findings.md`: adapted from the former SupaPi `review-fix` skill; the triage step follows the pstack review flow.
- `skills/supapi-mode/playbooks/opening-a-pr.md`: the Why, Scope, and Tradeoffs sections are adapted from the pstack `opening-a-pr` Playbook.
- `skills/blast-radius/SKILL.md`: adapted from pstack `blast-radius`. The `arena` fan-out is replaced with `explorer` children; rewritten for Pi.
- `skills/figure-it-out/SKILL.md`: adapted from pstack `figure-it-out`. Rewritten for Pi.
- `skills/ketchup/SKILL.md`: adapted from pstack `ketchup`. The `/bro` voice, `/visualize`, and PR and CI checks are replaced with Pi's session, git, Spec log, and `showing-me`; rewritten for Pi.
- `skills/no-prose/SKILL.md`: adapted from pstack `no-prose` at `cursor/plugins` commit `aa9d1df`. Scope, the enforcement ladder, and the eval harness are rewritten for Pi.
- `skills/reframe/SKILL.md`: adapted from pstack `reframe` at `cursor/plugins` commit `9e278fe`.
- `skills/review-orchestration/SKILL.md`: the report-only shape is adapted from pstack `interrogate`. Rewritten for Pi.
- `skills/take-over/SKILL.md`: adapted from prompts by Lauren Tan (poteto), author of pstack. The user passed the prompts on; they have no public source we can link. Rewritten for Pi.
- `skills/teach/SKILL.md`: adapted from pstack `teach`. The `how` skill is replaced with the investigation Playbook's how-it-works step, `unslop` with the skill's Voice rules, and image generation with `showing-me`. Rewritten for Pi.
- `skills/why/SKILL.md`: adapted from pstack `why` and its `epistemics.md` and `code-archaeology.md` references. Reduced to git and in-repo sources and rewritten for Pi.
- `skills/to-spec/SKILL.md`: Live Lanes follow pstack's live lanes.
- `skills/statechart/`: vendored from pstack `statechart` at `cursor/plugins` commit `eb55343ae3a4756eb49fee9367d1e870992414b4`; MIT notice in `skills/statechart/LICENSE.upstream`. Local changes: TLA+ runs use TLA-ts instead of Java TLC (`scripts/run.ts`, `scripts/test/checker.ts`, the tests that ran Java, and `SKILL.md`).
- `skills/performance-optimization/references/benchmark-checklist.md`: adapted from pstack `benchmark-checklist`. Rewritten for Pi, with macOS commands and agent-run measurements added.
- `skills/performance-optimization/references/eval-design.md`: adapted from the controls Lauren Tan added to the pstack `poteto-mode` Eval Playbook at `cursor/plugins` commit `aa9d1df`. Rewritten for Pi.
- `rules/principles/*.md` (all except `search-first`): each adapted from the pstack `principle-<name>` skill of the same name; see `rules/principles/LICENSE.upstream`. Rewritten for Pi.

## Matt Pocock — skills (MIT)

Source: [mattpocock/skills](https://github.com/mattpocock/skills).

- `skills/diagnose/SKILL.md`: adapted for Pi from the earlier `diagnose` skill, pinned before its rename at commit `694fa30311e02c2639942308513555e61ee84a6f`: https://github.com/mattpocock/skills/blob/694fa30311e02c2639942308513555e61ee84a6f/skills/engineering/diagnose/SKILL.md. Its current successor, `diagnosing-bugs`, was reviewed at commit `84fdeffd12f2ee307994d1eb6feb48173b6e0502`: https://github.com/mattpocock/skills/tree/84fdeffd12f2ee307994d1eb6feb48173b6e0502/skills/engineering/diagnosing-bugs.
- `skills/diagnose/references/reproduction-loops.md`: adapted from the `diagnosing-bugs` skill, reviewed at commit `84fdeffd12f2ee307994d1eb6feb48173b6e0502`: https://github.com/mattpocock/skills/tree/84fdeffd12f2ee307994d1eb6feb48173b6e0502/skills/engineering/diagnosing-bugs.
- `skills/domain-modeling/SKILL.md`: adapted from the `domain-modeling` skill at immutable commit [`84fdeffd12f2ee307994d1eb6feb48173b6e0502`](https://github.com/mattpocock/skills/blob/84fdeffd12f2ee307994d1eb6feb48173b6e0502/skills/engineering/domain-modeling/SKILL.md).
- `skills/to-spec/SKILL.md`: ideas adapted from the [to-spec skill](https://github.com/mattpocock/skills/blob/main/skills/engineering/to-spec/SKILL.md): no-interview synthesis, testing seams, glossary/ADR respect, and out of scope. The local skill paraphrases those ideas rather than copying upstream text. Rejected parts: issue-tracker publishing and triage labels, extensive story lists, and the no-file-path rule.
- `skills/supapi-mode/playbooks/opening-a-pr.md`: adapted from the in-progress [`pr` skill at commit `c55ee46073ed923f86ce59a5eb3b6d895095d1b7`](https://github.com/mattpocock/skills/tree/c55ee46073ed923f86ce59a5eb3b6d895095d1b7/skills/in-progress/pr).
- `skills/supapi-mode/playbooks/improve-codebase-architecture.md` and `skills/supapi-mode/references/architecture-html-report.md`: adapted from the [`improve-codebase-architecture` skill at commit `1429e4df7b36da88b03123bbe70dd62bb512bc18`](https://github.com/mattpocock/skills/tree/1429e4df7b36da88b03123bbe70dd62bb512bc18/skills/engineering/improve-codebase-architecture) (`SKILL.md`, `HTML-REPORT.md`). Local changes: `GLOSSARY.md` maps to the `CONTEXT.md` glossary and `CONTEXT-MAP.md`; glossary and ADR writes go through `context-docs`; narrow scopes stay in the main session and broad scopes use `explorer` children. Rejected parts: the `GLOSSARY.md`/`GLOSSARY-MAP.md` rename, `wayfinder` routing, and Codex `agents/openai.yaml` metadata.
- `skills/codebase-design/` (`SKILL.md`, `DEEPENING.md`, `DESIGN-IT-TWICE.md`): adapted from the [`codebase-design` skill at the same commit](https://github.com/mattpocock/skills/tree/1429e4df7b36da88b03123bbe70dd62bb512bc18/skills/engineering/codebase-design). Local change: design-it-twice children are read-only `explorer` subagents.

## Other sources

- Emil Kowalski — [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT), reviewed at commit `17a34418ac3085aa806f09be5669100ad13117a5`, and the workflows on [aiforui.dev/skills](https://aiforui.dev/skills). `skills/review-orchestration/lenses/motion.md` adapts the rules and values of the `review-animations` skill (`STANDARDS.md`) into the code-review lens shape. `skills/supapi-mode/references/ui-skills.md` adapts the `ask-emil` routing map and the four aiforui.dev workflows. `skills/supapi-mode/playbooks/ui-polish.md` merges the "Fix an Existing App" and "Polish Your Product" workflows. The `prototype` Playbook's variant switcher idea comes from the `prototype` skill, and the `correct` Playbook's design-taste level comes from the `learn-taste` skill. The other UI skills, including `ui-research` (upstream commit `82d613b20ae1ef6e8c1951232d8f8edabf784f95`), are used as installed, not copied.
- `skills/diagnose/SKILL.md`: also adapted from LegendApp's `diagnose` skill (MIT), source reviewed at commit `5a4be517989496d0bc59520a93976360dd1bff51`: https://github.com/LegendApp/legend-skills/tree/main/diagnose.
- `skills/prune-tests/SKILL.md`: adapted from Maze's MIT-licensed [caldoai `prune-tests` skill](https://github.com/caldoai/skills/tree/d5b68dace378219890d821adb3685538e2c69b04/skills/prune-tests), pinned to commit `d5b68dace378219890d821adb3685538e2c69b04`; see `skills/prune-tests/LICENSE.upstream`. The criteria are rewritten to use the local Principle, and scope, proof, and report steps are added for Pi.
- `skills/grilling/SKILL.md`: question cadence inspired by [mitsuhiko/agent-stuff's `/discuss`](https://github.com/mitsuhiko/agent-stuff/blob/main/commands/discuss.md) ([Apache-2.0](https://github.com/mitsuhiko/agent-stuff/blob/main/LICENSE)); expressed with local batching, UI, and lock rules.
- `skills/showing-me/SKILL.md`: adapted from HumanLayer's MIT-licensed `show-me` skill (see `README.md`). The `opening-a-pr` Summary section also derives from it.
- `skills/plain-report/SKILL.md`: the oversight idea comes from Andrej Karpathy's 2026-10-02 post on understanding LLM outputs. ASD-STE100 is the ASD Simplified Technical English specification. The rules are a paraphrased subset, not spec text; no specification text or dictionary is copied.
- `skills/performance-optimization/SKILL.md` and `references/web-and-backend-reference.md`: adapted from addyosmani/agent-skills.
- `skills/web-browser/SKILL.md`: from Mario Zechner's agent tools.
- ECC origin: `skills/e2e-testing`, `skills/regex-vs-llm-structured-text`, `skills/security-review`, `skills/tdd-workflow`, and `rules/principles/search-first.md` (from the ECC `search-first` skill, rewritten for Pi).
- Vercel agent-skills imports (`composition-patterns`, `react-best-practices`, `react-native-skills`, `react-view-transitions`): imported from local skill snapshots at repo commit `8c15b71c838f4ba6d8fe3a182026b8a6523f874f`; see `README.md` for the upstream commit.

Extension credits stay in each extension's `README.md`, `NOTICE`, or file header.
