# Progress

## Current

- **Step 1 — Engine core: DONE** (`3753388`).
- **Step 2 — Editor and local Play: DONE** (`44a82a3`): 233 tests, typecheck, lint, and editor production build passing.
- **Step 2b — in progress.** Shell/panels, Undo/Reset, canvas zoom/pointer controls, Design drop/drag commits, and the complete zone geometry workflow are done through `8738211`. Task 2b.4a-1 passed re-review and was committed as `eff5e06`. Task 2b.4a-2 passed re-review and was committed as `1a8fddb`. Task 2b.6a (Playwright setup and browser test) is in progress, followed by orchestrator screenshot review in 2b.6b. The test edits project metadata, clicks a token and empty stack using geometry-derived coordinates, verifies the readable log and no page scroll, and saves Design/Play screenshots. Current baseline: **301 tests**, typecheck, lint, and editor build passing.
- **Step 3 — paused.** The revised rule contract and plan are preserved, with no active worker or partial implementation. Step 3 resumes only after step 2b screenshot acceptance.
- Your `AGENTS.md` and `design_doc.md` edits are preserved and excluded from implementation commits.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- Browser-mounted form, Play, and canvas interactions are not jsdom-tested; pure models and SSR are covered. Specific gaps include token shape transitions, die and layout Apply/Reset, layout remove → Apply recovery, Play template/full-log toggling (including fullLog off), cyclic parents, mounted session resume/invalidation, top-bar Undo/Reset, zone pointer commit/cancel, click/drag interactions, and computed responsive layout (deferred to step 2b.6 screenshots).
- Track/hand arrangement, multi-level nesting, differing grid footprints, and some canvas style branches lack focused tests. Explicit error-path ghost-alpha restoration also lacks a direct test.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
