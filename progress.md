# Progress

## Current

**Build step 2 is complete.** The editor now has project/component/visual/zone/layout forms, a deterministic canvas, and local Play with resumable sessions, manual moves, redaction, nested logs, and exact replay. Integration review passed with **233 tests**, typecheck, lint, and editor production build; integration commit `44a82a3`.

**Build step 3 is starting.** Task 3.1 (rule schemas and reference validation) is in progress. The unspecified expression/effect/phase/scoring/runtime contracts are recorded in `rule_contract.md` and linked from `context.md`. Step 3 implements only the primitive rule runtime; step 4 adds Blockly, full template compilation/validation, and setup scripts.

## Completed steps

- **Step 1 — Engine core: DONE** (`3753388`): deterministic engine, transactions, replay, and redacted views.
- **Step 2 — Editor and local Play: DONE** (`44a82a3`): project editing, canvas, local sessions, nested logs, and exact replay.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not jsdom-tested; pure models and SSR are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling, cyclic parents, and mounted session resume/invalidation.
- Track/hand arrangement, multi-level nesting, differing grid footprints, and some canvas style branches lack focused tests.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` process edit is uncommitted user work and is excluded from implementation commits.
