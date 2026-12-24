# Build plan

Only the current build step appears here. Attempt/review history is in `history.md`. Worker diffs must stay under about 300 changed lines including tests.

## Step 1 — Engine core

- **1.1 DONE `fa255f5`:** tooling, JSON contracts, seeded PRNG.
- **1.2 DONE `430f27e`:** validated layouts and per-seat initialization.
- **1.3 DONE `cd2ee26`:** nested zones, movement, roles, and adjacency.

- **1.4 DONE `03696ec`:** attribute defaults/transitions with user-required safe-integer validation and regression coverage.

- **1.5a DONE `e7f6400`:** accepted/rejected move envelopes, cause remapping, visibility, and rollback helpers.

- **1.5b DONE `5c6b1b0`:** public primitive dispatcher with transactional rollback and sanitized rejection reasons.

- **1.6a DONE `e75be41`:** concrete stack shuffling with stored-seed randomness, events, and public dispatch.

- **1.6b DONE `b866501`:** deterministic move/game replay with full-stream verification.

- **1.7a DONE `3840538`:** pending-seat legal options independently validated through public apply.

- **1.7b DONE `fac7fef`:** redacted state DTOs with visibility, membership, identity, prompt, and clone safety.

- **1.7c DONE `6f494e2`:** event redaction with nested public schemas, viewer rules, and cause-chain filtering.

### 1.8 Step 1 integration — IN PROGRESS

- **Paths:** `test/core-replay.test.ts`; exports only if required.
- **Read:** all step 1 design contracts and current public exports.
- **Contract:** end-to-end initialize, pending-option legal filtering, attribute/zone/shuffle moves, rejection, authoritative replay, per-seat views, and redacted-stream comparison.
- **Acceptance:** direct/replay state and full streams equal; each seat’s direct/replayed views and redacted streams equal; hidden data stays redacted; all root checks/review pass; diff under 300 lines.
- **Out:** steps 2–7.

## Later steps

Plan each only after its predecessor passes: **2 Editor; 3 Phases/timing/core rules; 4 Effect templates/interpreter/setup; 5 Card text/icon parser; 6 MCTS then scripted bots; 7 Online rooms/chat.**
