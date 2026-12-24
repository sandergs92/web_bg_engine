# Progress

## Current

- **Step 1 — Engine core: DONE** (`3753388`).
- **Step 2 — Editor and local Play: DONE** (`44a82a3`): 233 tests, typecheck, lint, and editor production build passing.
- **Step 2b — in progress.** Task 2b.1a passed re-review and was committed as `51fd238`: responsive app shell, selectable left lists, central canvas, and selection-driven properties. Task 2b.1b passed re-review and was committed as `a11f8d2`. Task 2b.2a passed review and was committed as `736c44f`. Task 2b.2b passed review and was committed as `59229a4`: responsive canvas sizing, cursor zoom, pointer pan/selection, and transformed table outline. Task 2b.3a-1 passed review and was committed as `53cb69c`. Task 2b.3a-2a passed re-review and was committed as `daaf8cc`. Task 2b.3a-2b passed final review and was committed as `9695377`. Task 2b.3b-1 passed review and was committed as `12d546c`. Task 2b.3b-2a passed re-review and was committed as `6ef8520`. Task 2b.3b-2b (workspace zone geometry commits) is in progress. Current baseline: **278 tests**, typecheck, lint, and editor build passing. Draft shapes remain local until pointer-up and only valid geometry reaches updateZoneDefinition. Null grids derive from maximum zone/project footprints with a 1 mm minimum; moves preserve shape and bottom-right resize snaps bounds. Drops append, use the exact layout-only grid helper, and assign the first seat only for per-seat starting placements. See everything/full-log projection toggles remain assigned to 2b.4a.
- **Step 3 — paused.** The revised rule contract and plan are preserved, but no step 3 worker is active and no partial implementation exists. Step 3 resumes only after step 2b screenshot acceptance.
- The latest paused step 3 worker had not edited any files, so there was no partial schema work to revert or stash. Your `AGENTS.md` and `design_doc.md` edits are preserved and excluded from implementation commits.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not jsdom-tested; pure models and SSR are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling, cyclic parents, mounted session resume/invalidation, top-bar Undo/Reset, and computed responsive layout (deferred to step 2b.6 screenshots).
- Track/hand arrangement, multi-level nesting, differing grid footprints, and some canvas style branches lack focused tests. Mounted ResizeObserver/pointer/drag handlers, zone mode-priority/commit/cancel interactions, and explicit error-path ghost-alpha restoration also lack direct tests and are deferred to Playwright.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` process edit is uncommitted user work and is excluded from implementation commits.
