# Progress

## Current

Build step 1 is complete. Build step 2 tasks 2.1a–2.9b are complete, including editor forms, visual schemas, zones/layouts, canvas, and local Play with nested logs. Task 2.10a passed review and was committed as `9a20881`. Task 2.10b passed review and was committed as `04c7cf4`. Task 2.10c (step 2 integration and replay) is in progress. Current baseline: **232 tests** across engine and editor; typecheck, lint, and editor build pass. Task hashes and review history are in `history.md`.

## Completed steps

- **Step 1 — Engine core: DONE** (`3753388`): deterministic engine, transactions, replay, and redacted views.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not jsdom-tested; pure models and SSR are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling, cyclic parents, and mounted session resume/invalidation/parent-update behavior.
- Track/hand arrangement, multi-level nesting, differing grid footprints, and some canvas style branches lack focused tests.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` process edit is uncommitted user work and is excluded from implementation commits.
