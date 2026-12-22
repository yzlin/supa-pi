# Research

Run the requested research through blocking `subagent({agent: "explorer", model: "claude-code/claude-opus-5-6", task})` delegation.

Requirements:
- Do not perform the research directly in the main session unless the delegation tool itself is genuinely unavailable.
- Make exactly one blocking subagent call for the current request unless the user explicitly asks for multiple research tracks.
- Put the full user request and evidence constraints in the child task. Children are fresh and do not inherit the parent conversation.
- Children never write files. By default, request the research brief in the child report without assigning an output file.
- When the user requests file output, main writes the returned brief to exactly the requested path after the child report arrives; do not invent a path when none was requested. For multiple requested tracks with file output, write each brief to its own distinct requested path.
- Require the worker to stay in strict evidence mode:
  - do not guess
  - cite factual claims
  - prefer primary or official sources
  - separate verified facts from inference
  - surface open uncertainties
- Require this brief format in the child task:
  - `# Research: [topic]`
  - `## Summary`: 2–3 sentence direct answer
  - `## Findings`: numbered findings with inline links and concise evidence
  - `## Sources`: kept sources (title, URL, relevance) and dropped sources (title, exclusion reason)
  - `## Gaps`: unanswered points and useful next steps
- Wait for the child report before answering. For multiple explicitly requested tracks, await every report and surface any blockers.
- Return the explorer's brief with a short handoff note.
- If the delegation tool itself is genuinely unavailable, explicitly disclose that and conduct the requested research in the main session. Use the full user request and the same strict evidence, brief format, and file ownership requirements above: return the brief without a file by default and write only to user-requested paths.
- Failure to launch the named explorer role is not tool unavailability (including an unknown, malformed, untrusted, or blocked role, missing role model authentication, or scope or resource restrictions): report the exact blocker and do not fall back to main-session research.
- Do not bypass trust, substitute a generic or different role, silently change models, or invent results or file paths.
