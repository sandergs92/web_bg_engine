# Progress

## Current

- Step 1 engine core: done (`3753388`).
- Step 2 editor and local Play: done (`44a82a3`), interface milestone (`77dc3ce`, `6fd63c1`, `44e3345`).
- Step 3: in progress. Done up to 3.13a, the complete rule runtime and tic-tac-toe; next is 3.14a, Regicide setup. See `plan.md`.
- Tests: 504 engine and 204 editor unit tests, plus three Playwright tests last run at `44e3345`. Typecheck and lint pass.
- The rule editors are on hold. The work stops after both sample games pass.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted; eventCount condition item-context forwarding lacks a focused regression test although implemented. Direct supplied-context immutability is now covered at `be847b5`.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not all jsdom-tested; pure models, SSR, and real Chromium click/drag/resize flows are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling (including fullLog off), cyclic parents, mounted session resume/invalidation, top-bar Undo/Reset, zone pointer cancel, and computed responsive layout.
- Track/hand arrangement, multi-level nesting, differing grid footprints, small canvas labels, and some canvas style branches lack focused tests or need visual polish. Default unrelated zone overlap is fixed and real browser drag/resize coverage is complete. Browser resize expectations reuse production geometry helpers, with independent unit math coverage; explicit error-path ghost-alpha restoration also lacks a direct test.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
