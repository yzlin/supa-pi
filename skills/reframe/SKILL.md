---
name: reframe
description: "Teach the expert terms for what the user is building, borrow terms from neighboring fields that solved the same problem, and rewrite their description with them. Use for /reframe. Use domain-modeling to sharpen the project's own vocabulary instead."
---

# Reframe

Teach the user the expert terms for what they are building. Start from their own files, code, and description, not a summary. Keep this turn read-only.

If the description could name more than one problem, first list the two or three it could be, each with the term that names it and the sign that tells it apart from the others. Then teach the terms for the most likely one and say why you picked it.

1. Give 8 to 12 terms, ranked by how much each would change what gets built. For each: the term and its meaning in one plain sentence, the part of their description it names, one real project, paper, or system that uses it that way with a link, and what it lets them ask an agent for.
2. Pick 2 or 3 neighboring fields that solved the same shape of problem under other names. For each: what carries over, where the analogy breaks, and which terms come back.
3. Name what they did not mention but should care about.
4. Rewrite their description with the new terms.

Open every link with `fetch_content` and confirm it uses the term that way. Cut any citation you cannot confirm. No padding.

When a term should become project vocabulary, offer the `domain-modeling` skill; do not edit `CONTEXT.md` here.

## Attribution

Adapted from Lauren Tan's MIT-licensed [pstack `reframe` skill](https://github.com/cursor/plugins/tree/main/pstack) at `cursor/plugins` commit `9e278fe`.
