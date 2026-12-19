# UI skills

Load this when the work touches UI, motion, gestures, touch, or layout stability. It names which UI skill each step loads. The skills are installed globally; load one with `read` on its `SKILL.md` only when its step comes up. Before you recommend a skill, read its `SKILL.md`: the one-line summaries here are for routing only.

## By Playbook step

| Step | Load when |
| --- | --- |
| Shape (`feature` 2–3) | Nobody has checked how the best products solve it → `ui-research` before the `prototype` Playbook. The design itself is open → run the `prototype` Playbook first. The UI needs a dropdown, dialog, toast, drawer, command menu, drag and drop, or chart → `pick-ui-library` before you hand-roll it. |
| Build (`feature` 4, `bug-fix` 4) | One web animation → `animate`. Several elements moving together → `choreograph`. Finger-driven drag, swipe, or sheet → `gestures`; Apple-style springs and materials → `apple-design`. React Native or Expo → `animate-expo`. Sonner toasts → `ask-sonner`. A web app used on a phone → `mobile-native`. |
| Verify (`feature` 5, `bug-fix` 5) | Lists, rows, cards, or tables with user data → `break-ui` (worst-case data behind a dev toggle). Any new or changed motion → `animation-performance`. Anything that opens and closes (dialog, menu, drawer, toast) → `interrupt-ui`. Content that loads late or moves under a click → `fix-layout-shift`. Drive the result in a browser with the `web-browser` skill; a claim about feel needs a screenshot, a recording, or a trace. |
| Review gate | Motion changes get the `motion` review lens automatically. |

## By symptom

| The user says | Load |
| --- | --- |
| "Animate this", "add a press state", "open it from the button" | `animate` |
| "These should come in one after another", "the others jump into place" | `choreograph` |
| "It doesn't follow my finger", "it jumps when I let go", "make it swipeable" | `gestures` (Expo: `animate-expo`) |
| "What spring?", "the sheet feels dead", "snap like iOS" | `apple-design` |
| "It stutters", "janky", "should I add will-change" | `animation-performance` |
| "Buttons flash gray on tap", "the input zooms the page", "under the home indicator" | `mobile-native` |
| "The page jumps while it loads", "the button moved as I clicked" | `fix-layout-shift` |
| "Try the worst case", "stress-test this" | `break-ui` |
| "It jumps when I click quickly", "can't close it while it opens", "are animations interruptible" | `interrupt-ui` |
| "Which library should I use?" | `pick-ui-library` |
| "How do the best apps do this?", "find references", "prior art", "research this before we build it" | `ui-research` |
| "What's that called?" | `animation-vocabulary` |
| "Make this feel better", "review this popover", "tooltips feel sluggish" | `emil-design-eng` |
| "Too much moves", "the app feels slow", "what should animate", "audit the motion" | the `ui-polish` Playbook |

## Running `ui-research`

- Run it in the main session. It measures live products with the `web-browser` scripts, so do not hand it to an `explorer` child that returns only a summary.
- Save its screenshots, probe output, and handoff `.md` under `$TMPDIR/ui-research/`; this harness has no artifact tool.
- Its Required Output Format replaces the `plain-report` Final report shape for that reply.
- Its `/prototype` next step means the `prototype` Playbook. A handoff for work in this harness goes through `to-spec` instead of a pasted prompt.
- A native app as a reference needs `agent-desktop`, which needs an explicit user request. Without it, use the maker's docs or videos and mark the finding that way.

## Taste

Before building or changing UI, read `DESIGN.md` at the repository root when it exists. Design corrections the user repeats go there through the `correct` Playbook.
