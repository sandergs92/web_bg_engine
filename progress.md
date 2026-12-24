# Progress

## Current

- **Step 1 — Engine core: DONE** (`3753388`).
- **Step 2 — Editor and local Play: DONE** (`44a82a3`): 233 tests, typecheck, lint, and editor production build passing.
- **Step 2b — in progress.** Task 2b.1a passed re-review and was committed as `51fd238`: responsive app shell, selectable left lists, central canvas, and selection-driven properties. Task 2b.1b (top-bar history and reset) is in progress. See everything/full-log projection toggles are assigned to seat-canvas task 2b.4a so they will not be no-ops. Current baseline: **235 tests**, typecheck, lint, and editor build passing.
- **Step 3 — paused.** The revised rule contract and plan are preserved, but no step 3 worker is active and no partial implementation exists. Step 3 resumes only after step 2b screenshot acceptance.
- The latest paused step 3 worker had not edited any files, so there was no partial schema work to revert or stash. Your `AGENTS.md` and `design_doc.md` edits are preserved and excluded from implementation commits.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not jsdom-tested; pure models and SSR are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling, cyclic parents, mounted session resume/invalidation, and computed responsive layout (deferred to step 2b.6 screenshots).
- Track/hand arrangement, multi-level nesting, differing grid footprints, and some canvas style branches lack focused tests.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` process edit is uncommitted user work and is excluded from implementation commits.
