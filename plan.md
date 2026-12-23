# Build plan

Only the current build step appears here. Attempt/review history is in `history.md`. Worker diffs must stay under about 300 changed lines including tests.

## Step 1 — Engine core

- **1.1 DONE `fa255f5`:** tooling, JSON contracts, seeded PRNG.
- **1.2 DONE `430f27e`:** validated layouts and per-seat initialization.
- **1.3 DONE `cd2ee26`:** nested zones, movement, roles, and adjacency.

- **1.4 DONE `03696ec`:** attribute defaults/transitions with user-required safe-integer validation and regression coverage.

- **1.5a DONE `e7f6400`:** accepted/rejected move envelopes, cause remapping, visibility, and rollback helpers.

### 1.5b Public apply dispatcher — IN PROGRESS

- **Paths:** `packages/engine/src/apply.ts`, `index.ts`; `test/apply.test.ts`.
- **Read:** Engine contract, Costs, Game log; R7/R8.
- **Contract:** dispatch zone/attribute resolvers through 1.5a; convert every refusal/error to rollback without double-counting sequences.
- **Acceptance:** accepted/rejected event order, complete rollback, malformed/unknown moves, input purity, deterministic output; diff under 300 lines.
- **Test/out:** root checks; no shuffle/replay/views.

### 1.6 Seeded shuffle and replay — NOT STARTED

- **Paths:** `src/random-actions.ts`, `replay.ts`, `apply.ts`, `index.ts`; focused tests.
- **Read:** Engine contract, Stack, Game log; R7/R8.
- **Contract:** stored-seed stack shuffle; top draws remain `component.move`; replay moves/game with optional expected-event mismatch detection.
- **Acceptance:** direct/replay equality, generator advancement, initialization/rejection inclusion, tamper detection.
- **Test/out:** root checks; no die effects/views.

### 1.7 Legal moves and player views — NOT STARTED

- **Paths:** `src/legal.ts`, `view.ts`, `index.ts`; focused tests.
- **Read:** Engine contract, visibility, Game log; R13.
- **Contract:** enumerate current primitive moves; redacted state DTO and `redactEventsFor` for supplied streams.
- **Acceptance:** no nested hidden-data/event leaks; owners see hands; illegal/unaffordable moves excluded.
- **Test/out:** root checks; no prompts/bots/online.

### 1.8 Step 1 integration — NOT STARTED

- **Paths:** `test/core-replay.test.ts`; exports only if required.
- **Contract:** end-to-end initialize, legal attribute/zone/shuffle moves, rejection, views, and replay.
- **Acceptance:** direct/replay equality and all root checks/review pass.
- **Out:** steps 2–7.

## Later steps

Plan each only after its predecessor passes: **2 Editor; 3 Phases/timing/core rules; 4 Effect templates/interpreter/setup; 5 Card text/icon parser; 6 MCTS then scripted bots; 7 Online rooms/chat.**
