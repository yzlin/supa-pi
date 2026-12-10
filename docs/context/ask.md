---
summary: "Active Ask Extension schema, interaction behavior, and runtime boundaries."
read_when:
  - "Changing the public ask tool parameters, TUI behavior, validation, result shape, or clarification guidance."
---

# Ask Extension

Read when changing `extensions/ask/*`, prompt guidance for user clarification, or README claims about the active Ask Extension.

## Purpose

`ask` is the active structured clarification tool for interactive Pi sessions. It replaces plain-text clarification questions with a bounded TUI picker so agents can collect the minimum user input needed and then continue the original task.

Do not use it from background or non-interactive contexts. The tool returns an error envelope when `ctx.hasUI` is false.

## Public and compatibility names

- The public tool name is `ask`.
- The public session statistics command is `/ask-stats`.
- The tool lives under `extensions/ask` and uses direct `Ask*` symbols. The picker UI (state, keys, render, text, types, and `showAskDialog`) lives in `extensions/shared/ask-ui`, so `/execute` Spec review uses the same dialog.
- The tool and command do not register legacy aliases.
- Persisted custom entry identifiers remain `questionnaire-*` for compatibility.
- `/ask-stats` continues to read historical miss records and their `autoRedirected` and `redirectedAlready` fields.

The current naming does not change the input schema, TUI behavior, validation, or result contract documented below.

## Input schema

Tool parameters:

- `questions`: required array, 1-3 questions.
Each question:

- `id`: unique question identifier. Used in answers and `answersByQuestion`.
- `label`: optional short label for tabs and summaries. Defaults to `Q1`, `Q2`, etc.
- `prompt`: full prompt shown to the user.
- `options`: 2-5 options.
- `multiSelect`: optional boolean. When true, the question uses checkbox-style selection and a `Next` commit row.

Each option:

- `value`: returned value.
- `label`: visible label.
- `description`: optional muted helper text under the option.
- `preview`: optional preview content. When any option in the current question has preview content, the UI enables preview mode automatically.

Reserved values and labels are injected by the extension and cannot be supplied by callers:

- Values: `__other__`, `__next__`
- Labels: `Type something.`, `Next`

## Result union

Successful results are returned through `createAskEnvelope` as both text content and structured `details`.

When any answer is free text, the text content names those questions, says the replies may be questions or requests for clarification, and tells the model to reply in visible text before it re-asks them. Without this, Claude Opus 5.5 often answered replies such as "elaborate more on this" only in hidden reasoning and re-asked at once. A conditional "if it is a question" wording did not fix this in live tests. Results without free-text answers keep the plain `continue` line.

`details` contains:

- `questions`: normalized questions, including default labels.
- `answers`: answer union array.
- `cancelled`: false when submitted, true when cancelled or validation/UI errors occur.
- `summary`: text summary added for submitted answers.
- `answersByQuestion`: map keyed by question id, added for submitted answers.

Answer variants:

- Single-select option answer: `{ kind: "option", id, value, label, wasCustom: false, index, preview?, note? }`
- Custom answer: `{ kind: "custom", id, value, label, wasCustom: true, note? }`
- Multi-select answer: `{ kind: "multi", id, value: string[], label, wasCustom: false, multi: true, selectedOptions, note? }`

`index` is 1-based. `selectedOptions` contains original option fields, including `preview` when supplied, plus a 1-based `index`. `preview` is copied onto submitted single-select option answers only. `note` is available for preview-enabled single-select/custom answers; the UI does not expose note editing for multi-select questions.

Cancelled or invalid runs return text content plus `details.cancelled: true`; validation errors also include `details.error` with issue objects.

## Completed result cards

Completed successful `ask` result cards retain a compact checkmarked summary by default. The configured `app.tools.expand` action (`Ctrl+O` by default) expands a card to show the full retained human-facing question label and prompt plus the chosen answer details: labels, descriptions, previews, notes, exact custom text, and every chosen multi-select option, or `(none)` for an empty selection.

Expanded cards hide unchosen options and internal ids and values. Expanded fields are not truncated, and terminal control sequences are stripped for display. This presentation does not change model-facing content or the result shape, and cancelled or invalid output remains unchanged. Existing persisted results render from their retained details without migration.

## Custom UI composition

The Ask Extension opens its TUI through `showAskDialog` (`extensions/shared/ask-ui/dialog.ts`), which calls `ctx.ui.custom`, after validation passes. An aborted tool signal cancels the open dialog. Pi owns regular and fullscreen rendering composition, so the extension does not wrap or replace the rendering surface. Validation errors return the cancelled error envelope without opening the custom UI. Internal callers may set `custom: false` on a question to drop the `Type something.` row; the `ask` tool schema does not accept that field, and the tool strips it.

## Keyboard behavior

Base single-question behavior:

- `↑` / `↓` or `k` / `j`: move option cursor.
- `Enter` or `Space`: select current row.
- `Esc`: cancel.
- Selecting `Type something.` opens editor input; `Enter` submits non-empty custom text and `Esc` exits input. Empty custom text is rejected and keeps the editor open.

Multiple questions:

- `Tab` / `→` / `l`: next tab.
- `Shift+Tab` / `←` / `h`: previous tab.
- After each single-select answer, focus advances to the next question or review tab.
- Review tab lists submitted answers by question label. Multi-select answers show their comma-separated selected labels, or `(none)` for an empty commit.
- Review tab requires all questions answered before `Submit` can complete and shows an `Unanswered:` warning for missing labels. `Cancel` is always available.

Multi-select questions:

- `Space` / `Enter`: toggle selected option.
- `Next`: commits the current selected set, including an empty set if none are selected.
- Multi-select omits the custom-answer row.

Preview mode:

- Enables automatically for the current question when any option has `preview` content, including multi-select questions.
- Wide layouts keep option titles in the left column and the active preview in the right column, bounded to 12 wrapped lines.
- Narrow layouts render the option list followed by a stacked active Preview section, bounded to 12 wrapped lines.
- In both layouts, only the highlighted option preview is rendered; inactive option previews are not rendered.
- Single-select custom rows show `Custom answer preview will appear after you type it.` while highlighted.
- Rows without preview content show `No preview available.` in the active preview pane.
- Extension-provided display text strips terminal control sequences before rendering.
- A preview wrapped in one outer fenced code block renders the fence contents without the surrounding backtick fence.
- Multi-select preview mode supports highlighted-option previews while retaining checkbox toggles and the `Next` commit row. The `Next` row has no preview unless the injected row is highlighted, in which case the pane shows `No preview available.`
- `n`: edit a preview note for the current single-select question.
- In note editor, `Enter` saves the note and `Esc` cancels note editing.

## Validation

`validateAskParams` rejects:

- Question count outside 1-3.
- Option count outside 2-5.
- Duplicate question ids.
- Duplicate option values within a question.
- Duplicate option labels within a question.
- Reserved option values or labels.

Multi-select questions may include option previews. They still omit the custom-answer row and preview note editing.

Validation failures return a cancelled error envelope and do not open UI.

## No-visible-text check

Before the numbered-item check, `ask` inspects the assistant message that holds the ask call, when no option has a preview. `extensions/ask/visible-context.ts` owns the check. Earlier tool results in the same message are skipped to find that message. Progress notes from earlier in the turn do not count, because they rarely carry the findings the question depends on.

- The message has a text block: the ask opens unchanged.
- The message has no text block but has thinking: the ask opens, and the dialog shows that thinking above the first question's prompt. It uses the blocks whose Anthropic signature carries the `narration` tag; when none does, it uses the latest thinking block. The tag is read from the opaque signature header, which is undocumented, so a miss only drops to the fallback. The numbered-item check then counts this context as seen.
- The message has neither: `ask` refuses with a cancelled error envelope without opening UI. The message tells the model to write the findings, numbers, or tradeoffs in the same reply, then ask again, or to put each option's detail in its preview. A repeat refusal in the same turn tells it to stop calling ask and ask in plain text.

Why thinking is shown instead of refused: in session `01a2586e`, Opus wrote its user-facing summary in `narration` thinking blocks, which `hideThinkingBlock` hides. Across sessions from 2026-11-25, 108 of 116 refusals had such a block, and 28 turns ended in two refusals and a plain-text question; the refusal hint did not change where the model wrote.

Origin: session `01a1ab6c` asked "New evidence: …", "Given those costs, …", and, after the user replied "what costs? you didn't show me", "With those costs shown: …". All three had empty text, and the findings were only in hidden thinking. A replay over 707 asks from 14 days of sessions refused 121 (17%). The user chose this strict rule over narrower ones with fewer refusals; each refusal costs one retry.

## Unseen numbered-item refusal

After validation, `ask` refuses a request whose option label is only a reference to numbered items, such as `1 + 2 (recommended)`, `2 only`, `Option 3`, or `All four`, when those items are not defined in text the user has seen. `extensions/ask/item-references.ts` owns the check. Seen text is user and assistant text blocks on the current branch, plus displayed extension messages such as review reports, plus the ask's own prompt, descriptions, and previews. Thinking and tool results do not count. An item counts as defined when a line starts with a list marker (`1.`, `2)`, `(3)`), a labelled heading (`**Option 4** —`, `Part 1:`), or a table row (`| 1 |`).

A label that also names its choice, such as `RPC-only fix (option 1)` or `Fix all 3 now`, passes. Sizes and durations such as `1920 + 1080 px` pass. The refusal returns a cancelled error envelope without opening UI, and its message tells the model to list the items visibly, then ask again. Origin: a session asked `1 + 2 / 2 only / All four` after enumerating an issue's four parts only in hidden reasoning. A replay over 2,685 past asks refused that one and one more borderline case.

## Plain-text clarification diagnostics

After a UI-backed run ends without an `ask` result, the extension may log assistant text that heuristically resembles a plain-text clarification. This diagnostic is intentionally uncertain: advice, examples, quoted or code questions, and rhetorical questions can match. The entry remains session-only diagnostic data and does not notify the user, inject a message, or trigger another model turn.

New records retain the historical `questionnaire-plain-text-miss` identifier and historical fields for `/ask-stats` compatibility, with `autoRedirected: false` and `redirectedAlready: false`. `/ask-stats` still reports old records that have either field set. Remove this compatibility only when historical session records are explicitly migrated or retired.

## Intentional divergences from rpiv

This extension is locally maintained for Pi and is not a drop-in rpiv clone.

Intentional differences:

- Uses Pi `registerTool` and `ctx.ui.custom` instead of an rpiv runtime boundary.
- Keeps answers as a discriminated TypeScript union with Pi tool `details`, including `answersByQuestion` for easier agent consumption.
- Injects reserved `Type something.` and `Next` rows rather than requiring callers to model those options.
- Supports up to 3 questions and 5 options per question to keep clarification small and decision-oriented.
- Provides an explicit review tab for multi-question flows before final submission.
- Allows empty multi-select commits instead of forcing at least one selected option.
- Preview mode is activated by option preview content and supports both single-select and multi-select questions, but only the active option preview is rendered.
- Preview notes remain single-select only to keep multi-select result semantics clear.
- Logs likely plain-text clarification candidates in UI-backed sessions for diagnostics without warning, correction, or automatic follow-up.
