# Build plan

Only the current build step appears here. Attempt/review history is in `history.md`. Worker diffs must stay under about 300 changed lines including tests.

## Step 1 — Engine core

- **1.1 DONE `fa255f5`:** tooling, JSON contracts, seeded PRNG.
- **1.2 DONE `430f27e`:** validated layouts and per-seat initialization.
- **1.3 DONE `cd2ee26`:** nested zones, movement, roles, and adjacency.

- **1.4 DONE `03696ec`:** attribute defaults/transitions with user-required safe-integer validation and regression coverage.

- **1.5a DONE `e7f6400`:** accepted/rejected move envelopes, cause remapping, visibility, and rollback helpers.

- **1.5b DONE `5c6b1b0`:** public primitive dispatcher with transactional rollback and sanitized rejection reasons.

### 1.6a Seeded stack shuffle — IN PROGRESS

- **Paths:** `src/random-actions.ts`, `apply.ts`; `test/random-actions.test.ts`.
- **Read:** Engine contract, Stack, Game log; R7/R8.
- **Contract:** internal `zone.shuffle` uses a concrete zone-instance ID, stored generator, and unbiased shuffle; reindex stack positions and emit zone-visible `zone.shuffled`; extend public apply.
- **Acceptance:** reproducibility/generator advancement, ordering/events/visibility, invalid/non-stack/no-op refusal, purity; diff under 300 lines.
- **Test/out:** root checks; no replay/views/die effects.

### 1.6b Deterministic event-stream replay — NOT STARTED

- **Paths:** `src/replay.ts`, `index.ts`; `test/replay.test.ts`.
- **Read:** Engine contract, Game log; R7/R8.
- **Contract:** `replayMoves` and `replayGame` collect accepted/rejected events and optionally detect expected-stream mismatch; initialization included in game replay.
- **Acceptance:** direct/replay equality, JSON round-trip, rejection inclusion, tamper detection; diff under 300 lines.
- **Test/out:** root checks; no views/later rules.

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
