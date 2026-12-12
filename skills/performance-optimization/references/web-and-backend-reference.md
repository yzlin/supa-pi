# Web and backend performance reference

Lookup tables for the `performance-optimization` skill. Use them to pick where to measure and to start a budget conversation; they never replace a profile of the actual path.

## Where to Measure First

| Symptom | Start Here |
| --- | --- |
| First page load slow | Network waterfall, TTFB, render-blocking resources, bundle size, LCP element |
| Interaction lag | Main-thread long tasks, re-renders, expensive event handlers, synchronous work |
| Navigation slow | Data waterfalls, API response times, route-level code splitting, duplicate fetches |
| API endpoint slow | Query logs, indexes, N+1 patterns, external calls, serialization size |
| Intermittent latency | lock contention, GC pauses, connection pools, retries, third-party dependency latency |
| Memory growth | heap snapshots, retained references, unbounded caches, large in-memory queues |

## Web Vitals Targets

| Metric | Good | Needs Improvement | Poor |
| --- | --- | --- | --- |
| LCP | ≤ 2.5s | ≤ 4.0s | > 4.0s |
| INP | ≤ 200ms | ≤ 500ms | > 500ms |
| CLS | ≤ 0.1 | ≤ 0.25 | > 0.25 |

## Common Anti-Patterns

### Backend / Data

- N+1 database or network calls
- fetching all rows instead of paginating/limiting
- missing indexes tied to changed query patterns
- unbounded caches without TTL/max size/invalidation
- synchronous CPU-heavy work in request handlers
- large response payloads or duplicated serialization
- slow third-party calls without timeout, cancellation, fallback, or isolation

### Frontend / Web

- large initial bundle from broad imports or heavy dependencies
- route or component code not split when rarely used
- images without dimensions, responsive sizes, lazy loading, or format optimization
- render-blocking scripts/styles when deferral is possible
- layout shifts from late-loading content or fonts
- controlled input lag from excessive re-rendering

### React

- memoization everywhere without profiling
- unstable object/function props passed to memoized or expensive children
- expensive computations in render paths
- components defined inside components causing remounts
- effects that create waterfalls or duplicate fetches

## Performance Budgets

Use project-specific budgets when available. If none exist, these are starting points, not universal law:

- initial JavaScript bundle: < 200KB gzipped
- CSS: < 50KB gzipped
- above-the-fold image: < 200KB where practical
- API response time: < 200ms p95 for common read paths
- Time to Interactive: < 3.5s on representative mobile network/device
- Lighthouse Performance: ≥ 90 for key pages

Do not fail work solely on generic budgets when the project has different constraints. Use budgets to start the review conversation.
