# Progress

## Current

Build step 1 is complete with 93 tests and end-to-end replay review. Build step 2 task 2.1a passed review and was committed as `568393e`: React/Vite tooling and a real Design/Play shell now build successfully. Task 2.1b passed review and was committed as `24f49bf`. Task 2.2a passed review and was committed as `3ba98d7`. Task 2.2b passed re-review and was committed as `4fc87ce`. Task 2.3 passed review and was committed as `203e58f`. Task 2.4a passed review and was committed as `1f99e75`. Task 2.4b passed re-review and was committed as `53a2fc3`. Task 2.4c-1 passed review and was committed as `625e3e9`. Task 2.4c-2 passed re-review and was committed as `196773e`. Task 2.4c-3 passed review and was committed as `e0984d5`. Task 2.5a passed review and was committed as `5168549`. Task 2.5b-1 passed review and was committed as `6f72881`. Task 2.5b-2 passed re-review and was committed as `c7ea2e8`. Task 2.5c passed review and was committed as `4208ddd`. Task 2.5d passed final review and was committed as `a53e2ec`. Task 2.5e passed re-review and was committed as `21a4777`. Task 2.6a passed final review and was committed as `f66b79f` after direct resolution of three adjacency findings. Task 2.6b passed re-review and was committed as `413849c`. Task 2.7a passed review and was committed as `f31f79a`. Task 2.7b-1 passed re-review and was committed as `2a27474`. Task 2.7b-2 passed re-review and was committed as `402aa31`. Task 2.8a passed re-review and was committed as `daf5874`. Task 2.8b passed review and was committed as `b5d53bd`. Task 2.9a passed re-review and was committed as `ddf89c7`. Task 2.9b (local Play UI and log) is in progress. Current baseline: **221 tests** across engine and editor, typecheck, lint, and editor build pass.

## Completed steps

- **Step 1 — Engine core: DONE** (`3753388` integration): deterministic engine, transactions, replay, and redacted views.

## Blocked

None.

## Known issues

- Nonblocking: public apply has no mocked envelope-metadata failure test.
- Task 2.1a's tsconfig note was resolved and reviewed in task 2.1b.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Nonblocking: default `board.png`/`card-back.png` are replaceable filename strings without bundled assets; canvas/assets remain future work.
- Nonblocking: form browser interactions are not jsdom-tested; pure updates and server rendering are covered. Token shape transitions, die Add/Remove/blur, card-layout Apply/Reset, zone Apply/Reset, and layout remove → Apply recovery also lack direct mounted tests.
- Nonblocking: track/hand arrangement, multi-level nesting, and differing grid footprints lack focused geometry tests. Canvas mounted null-getContext, fillStyle, and polygon/public-style draw-call coverage is also incomplete.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` process edit is uncommitted user work and must not be included in implementation commits.
