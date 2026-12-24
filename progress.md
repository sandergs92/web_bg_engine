# Progress

## Current

- **Step 1 — Engine core: DONE** (`3753388`).
- **Step 2 — Editor and local Play: DONE** (`44a82a3`): 233 tests, typecheck, lint, and editor production build passing.
- **Step 3 — re-planned and ready to start.** `rule_contract.md` now includes dynamic targets, generated moves, `replaceEvent`, current-turn-only GameState history, and Design/Play rule editing. Revised task 3.1a-1 (dynamic expression and move contracts) is **ready but not started**, followed by 3.1a-2 effect/authored-rule contracts; no worker is active.
- The paused worker’s superseded `types.ts`, fixture migrations, and new type test were reverted. Your `AGENTS.md` edit and the revised shared documents were preserved.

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
