---
name: performance-optimization
description: Use when performance requirements exist, users report slow behavior, monitoring shows regressions, Core Web Vitals or load times need improvement, code handles large datasets/high traffic, or a speedup's cost or load needs weighing. Measure and profile first, fix only the top bottleneck, and report each proposal's cost, load, and risk to existing behavior.
---

# Performance Optimization

Measure before optimizing. Performance work without measurement is guessing. Profile first, rank where the time goes, fix only the top cost, measure again, then add a guard when feasible. Every proposal carries an impact report and must not break existing behavior.

## When to Activate

- Performance requirements exist in the spec, such as load-time budgets or response-time SLAs
- Users, monitoring, or tests report slow behavior
- Core Web Vitals or Lighthouse scores regress
- A change introduces high-volume data, large lists, heavy rendering, or high-traffic endpoints
- Profiling identifies a bottleneck that needs fixing

Do **not** use this skill for speculative micro-optimization without evidence or a plausible regression path.

## Workflow

1. **Measure**: establish baseline numbers for the path the user waits on, with synthetic tests, logs, traces, or production data. Follow Safe Measurement below.
2. **Profile**: split that path into phases (a timing wrapper around fetch or DB calls, a waterfall, a CPU profile) and give each phase's share of the total. A cause found by reading code is a hypothesis until a profile confirms it. Note serial stages: each waits for its slowest call.
3. **Identify**: name the top phase or two as the bottleneck. List the rest as `Not worth it: <phase>, <share>` and do not optimize them. Use the Amdahl bound (benchmark checklist question 3) to cap the best possible gain.
4. **Propose**: for each candidate fix of the bottleneck, write an Impact Report (below). Order fixes by gain. Stop and let the user pick before any edit, unless they already chose one.
5. **Fix**: make the smallest targeted change that addresses the chosen bottleneck and keeps existing behavior.
6. **Verify**: rerun the same measurement and compare before/after. Before you report the number, run `references/benchmark-checklist.md`. For a live model eval of a prompt, skill, or model change, design the runs with `references/eval-design.md` first. Run the checks named in the Impact Report's Existing behavior row.
7. **Guard**: add a benchmark, perf test, monitoring, budget, or documented follow-up when feasible.

If measurement is blocked, state what is missing and why the risk is still concrete.

## Impact Report

Give one per proposed fix. Answer every row with a number or evidence, or write `unknown — <why>`. Label estimates as estimates with a range.

| Row | Answer |
| --- | --- |
| **Gain** | expected change on the user's path, capped by the profiled share of the phase it removes |
| **Cost** | infra or plan changes, DB time as % of daily total, egress, third-party or API quota, LLM tokens, new paid services |
| **Service load** | extra requests per minute or burst, self-inflicted flood, shared rate limits or concurrency slots real users also need, DB connections and CPU at peak, when it runs |
| **Existing behavior** | which current behavior it touches, and the test or check that proves it is unchanged |
| **Data correctness** | staleness window, cache-key or tenant/origin leakage, consistency with other paths that show the same data |
| **Rollout** | trial run, kill switch, rollback path, migration reversibility |

A proposal MUST keep existing behavior. A fix that changes what users see or get (staleness, precision, ordering, limits, error handling) is a tradeoff: present it as a separate option for the user to decide, never folded into a "pure" speedup.

## Safe Measurement

- Use read-only queries against shared, staging, or production databases (`EXPLAIN ANALYZE` only on reads; never on writes).
- Put profiling scripts outside the repository, such as `$TMPDIR/perf-<topic>/`.
- Run local servers on your own free port; leave processes you did not start alone and stop the ones you did.
- Do not raise rate limits or disable guards on shared environments; do it only on a local instance.
- Say where each number came from: environment (local, staging, production), network location, and cache state (cold or warm).

## Where to Look

For where to measure first by symptom, Web Vitals targets, common backend/web/React anti-patterns, and starting budgets, read `references/web-and-backend-reference.md`. Use `skills/react-best-practices` for React/Next.js-specific rules and `skills/react-native-skills` for React Native/mobile performance.

## Verification Checklist

After performance-related changes:

- [ ] before/after measurements exist, or missing measurement is explained
- [ ] the specific bottleneck is identified by a phase profile, with minor phases set aside
- [ ] the change addresses the bottleneck directly
- [ ] an Impact Report exists for the chosen fix
- [ ] existing behavior tests still pass
- [ ] Web Vitals or Lighthouse checked for page-load work
- [ ] bundle size checked when client imports/dependencies changed
- [ ] endpoint/query timing checked when backend data paths changed
- [ ] no new unbounded data fetch, cache, loop, or queue introduced
- [ ] regression guard added when the risk is recurring

## Red Flags

- optimization without measurement or a concrete regression path
- optimizing a phase the profile shows is minor
- a proposal with no cost, load, or existing-behavior answer
- “fast on my machine” as the only evidence
- broad rewrites sold as optimization
- caching without invalidation or max size
- concurrency without cancellation/error handling
- `useMemo` / `React.memo` everywhere
- list endpoints without limits
- no production monitoring for user-facing performance risks
