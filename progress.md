# Progress

## Current

- **Step 1 — Engine core: DONE** (`3753388`).
- **Step 2 — Editor and local Play: DONE** (`44a82a3`).
- **Step 2b — Interface milestone: DONE** (`77dc3ce`). Responsive shell/panels, Design drag/drop and zone geometry, seat projection, Play click/drag moves, readable nested logs, and independent visibility toggles are complete. Playwright passed in the worker and in an independent rerun. Both 1440×900 screenshots were personally inspected and accepted with nonblocking notes about small canvas labels and default zone overlaps.
- **Step 2b follow-up — DONE:** 2b.7a (`6fd63c1`) separated unrelated default zones; 2b.7b (`44e3345`) added real Design drag/resize browser coverage and canonical Play targets. All three Playwright tests and **363 unit tests** pass, along with typecheck, lint, and editor build. The orchestrator personally inspected and accepted all four 1440×900 screenshots.
- **Step 3 — in progress.** Tasks 3.1a-1 (`1744577`), 3.1a-2 (`88e49ff`), 3.1b (`8ea967c`), 3.1c (`1c201c1`), 3.1a-3a (`6badde4`), and 3.1a-3b (`31b4167`) passed review. Task 3.2a-1a-1 is complete at `e6bb109` after scope splits kept the readable diff at 215 lines. Task 3.2a-1a-2 (attribute holders and zone/seat queries) is in progress. Current baseline: **398 unit tests plus three Playwright tests**, typecheck, lint, and editor build passing. Current baseline: **383 unit tests plus three Playwright tests**, typecheck, lint, and editor build passing. User requirements include conditional eventCount, optional post-cost effects, move-only replacement, per-seat scoring, and JSON-only tic-tac-toe. Oversized tasks are split without compacting code or tests.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted; eventCount condition item-context forwarding lacks a focused regression test although implemented; literal immutability test snapshots but does not directly supply its context.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not all jsdom-tested; pure models, SSR, and real Chromium click/drag/resize flows are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling (including fullLog off), cyclic parents, mounted session resume/invalidation, top-bar Undo/Reset, zone pointer cancel, and computed responsive layout.
- Track/hand arrangement, multi-level nesting, differing grid footprints, small canvas labels, and some canvas style branches lack focused tests or need visual polish. Default unrelated zone overlap is fixed and real browser drag/resize coverage is complete. Browser resize expectations reuse production geometry helpers, with independent unit math coverage; explicit error-path ghost-alpha restoration also lacks a direct test.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` and `design_doc.md` process/specification edits are uncommitted user work and are excluded from implementation commits.
