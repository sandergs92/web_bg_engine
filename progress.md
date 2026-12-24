# Progress

## Current

- **Step 1 — Engine core: DONE** (`3753388`).
- **Step 2 — Editor and local Play: DONE** (`44a82a3`).
- **Step 2b — Interface milestone: DONE** (`77dc3ce`). Responsive shell/panels, Design drag/drop and zone geometry, seat projection, Play click/drag moves, readable nested logs, and independent visibility toggles are complete. Playwright passed in the worker and in an independent rerun. Both 1440×900 screenshots were personally inspected and accepted with nonblocking notes about small canvas labels and default zone overlaps.
- **Step 3 — paused for re-plan.** Tasks 3.1a-1 (`1744577`), 3.1a-2 (`88e49ff`), 3.1b (`8ea967c`), and 3.1c (`1c201c1`) passed review. Last accepted baseline: **361 tests**, typecheck, lint, and editor build passing. The expression worker was interrupted before tests; its oversized compacted draft is uncommitted and will be shelved.
- **Next:** 2b.7a is complete at `6fd63c1`; unrelated default zones now have gaps while host containment/per-seat copies remain intentional. Task 2b.7b (real Playwright component drag/zone resize with canonical Play targets and personal screenshot inspection) is in progress. Current baseline: **363 tests**, typecheck, lint, and editor build passing. User contract additions follow before expression task 3.2a-2: component/zone reads, conditional eventCount, optional post-cost core-action effects, move-only replacement, per-seat scoring, and a JSON-only tic-tac-toe sample/integration. Oversized tasks will be split without compacting code or tests.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not jsdom-tested; pure models and SSR are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling (including fullLog off), cyclic parents, mounted session resume/invalidation, top-bar Undo/Reset, zone pointer commit/cancel, click/drag interactions, and computed responsive layout.
- Track/hand arrangement, multi-level nesting, differing grid footprints, small canvas labels, and some canvas style branches lack focused tests or need visual polish. Default zone overlaps and missing real browser drag/resize coverage are required 2b.7 fixes. Explicit error-path ghost-alpha restoration also lacks a direct test.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` and `design_doc.md` process/specification edits are uncommitted user work and are excluded from implementation commits.
