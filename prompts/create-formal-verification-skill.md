---
description: Formally verify the riskiest promise in this repo and leave a project verify skill
argument-hint: "[area, bug, or property to verify]"
---

Read `~/.pi/agent/skills/create-formal-verification-skill/SKILL.md` and follow it as canonical for this explicit command.

When the skill verifies a model of the design rather than the code, also turn each verified property into a property-based test or a runtime assertion on the real code (fast-check, Hypothesis, or the repository's generator library), and name that test in the generated verify skill. A model check says nothing about whether the code implements the model.

If that file does not exist, stop and print only this install command:

`/skill install https://github.com/cursor/plugins/tree/main/pstack/skills/create-formal-verification-skill`

Request:
$@
