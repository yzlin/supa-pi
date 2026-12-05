# AGENTS.md

- Run `bun format` before `bun run check`.
- Sibling imports fail `extensions/extension-boundaries.test.ts`. Copy the minimal logic into the importing extension instead; move it to `extensions/shared/` only when the user asks for that refactor.
- `extensions/shared/ask-ui` holds the ask picker UI, shared by `ask` and `execute` Spec review (moved by explicit request).
