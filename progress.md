# Progress

## Current

- **Step 1 — Engine core: DONE** (`3753388`).
- **Step 2 — Editor and local Play: DONE** (`44a82a3`).
- **Step 2b — Interface milestone: DONE** (`77dc3ce`). Responsive shell/panels, Design drag/drop and zone geometry, seat projection, Play click/drag moves, readable nested logs, and independent visibility toggles are complete. Playwright passed in the worker and in an independent rerun. Both 1440×900 screenshots were personally inspected and accepted with nonblocking notes about small canvas labels and default zone overlaps.
- **Step 2b follow-up — DONE:** 2b.7a (`6fd63c1`) separated unrelated default zones; 2b.7b (`44e3345`) added real Design drag/resize browser coverage and canonical Play targets. All three Playwright tests and **363 unit tests** pass, along with typecheck, lint, and editor build. The orchestrator personally inspected and accepted all four 1440×900 screenshots.
- **Step 3 — PAUSED at user request after `c62a92d`; no active worker.** Contract tasks 3.1a-1/2, 3.1b/c, and 3.1a-3a/b plus runtime slices 3.2a-1a-1/2/3 are complete. Task 3.2a-1a-3 added component zones/owners, validated per-seat copies, and unique cyclic seat targets; review initially blocked duplicate neighboring seats, then approved the target-uniqueness fix. Current baseline: **410 unit tests plus three Playwright tests**, typecheck, lint, editor build, and diff-check passing. Next task 3.2a-1b (derived values, active phase, and operators) is **NOT STARTED**. Remaining user requirements include conditional eventCount, post-cost effects, move-only replacement, per-seat scoring, and JSON-only tic-tac-toe. Oversized tasks are split without compacting code or tests.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted; eventCount condition item-context forwarding lacks a focused regression test although implemented. Direct supplied-context immutability is now covered at `be847b5`.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not all jsdom-tested; pure models, SSR, and real Chromium click/drag/resize flows are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling (including fullLog off), cyclic parents, mounted session resume/invalidation, top-bar Undo/Reset, zone pointer cancel, and computed responsive layout.
- Track/hand arrangement, multi-level nesting, differing grid footprints, small canvas labels, and some canvas style branches lack focused tests or need visual polish. Default unrelated zone overlap is fixed and real browser drag/resize coverage is complete. Browser resize expectations reuse production geometry helpers, with independent unit math coverage; explicit error-path ghost-alpha restoration also lacks a direct test.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` and `design_doc.md` process/specification edits are uncommitted user work and are excluded from implementation commits.
