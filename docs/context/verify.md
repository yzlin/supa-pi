---
summary: "How agents check, run, and prove changes in the SupaPi harness."
read_when:
  - "Verifying a change, reproducing a bug, or running the harness."
---

# Verify map

## Check

`bun format && bun run check`

## Run

- `pi` from any directory loads this checkout live: `~/.pi/agent/extensions/supa-pi` is a symlink to this repository. Run `/reload` in an open session after an edit.
- Headless and isolated from the live install: `pi -p --no-session -ne -ns -np -e /Users/yzlin/dev/yzlin/pi-claude-code/src/index.ts -e <extension path> [--skill <skill dir>] "<prompt>"`. The `-e` for `pi-claude-code` supplies the default `claude-code` provider.

## Entry points

| Feature or subsystem | How to reach it | Evidence |
| --- | --- | --- |
| An extension under `extensions/` | `bun test extensions/<name>`; headless `pi -p` with `-e extensions/<name>` | test output; `pi -p` transcript |
| Extension registration | `bun test tests/integration` | test output |
| Skills and Playbooks (`skills/`, `prompts/`) | `bun test extensions/skills`; headless `pi -p` with `--skill skills/<name>` | contract tests pin wiring only; a `pi -p` transcript shows model behavior |
| Agent behavior across arms | `evals/paired-path/` (see its README) | per-arm scores |

## Evidence

- Targeted `bun test` output for code.
- A `pi -p` transcript for runtime behavior; a contract test only proves that text is present.
- Paired-path eval results for claims about agent behavior.
