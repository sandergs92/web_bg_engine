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

### 1.7a Pending-decision legal moves — IN PROGRESS

- **Paths:** `src/legal.ts`, `index.ts`; `test/legal.test.ts`.
- **Read:** Engine contract, prompts; R7/R8.
- **Contract:** until step 3 authored actions, return only current pending-seat options whose public apply succeeds; otherwise `[]`. Primitive apply remains manual API because value/grid domains are unbounded.
- **Acceptance:** wrong seat/actor, illegal and unaffordable options excluded; purity/determinism; diff under 300 lines.
- **Test/out:** root checks; no authored actions/views.

### 1.7b Redacted state views — NOT STARTED

- **Paths:** `src/view.ts`, `index.ts`; `test/view.test.ts`.
- **Read:** Engine contract, zone visibility; R13/R15.
- **Contract:** explicit DTO without project/generator/log; omit hidden zones/components and private prompts; filter child references and unsafe modifiers/windows.
- **Acceptance:** owners see hands; no nested hidden IDs/attributes leak; JSON/purity; diff under 300 lines.
- **Test/out:** root checks; no event redaction/bots.

### 1.7c Event-stream redaction — NOT STARTED

- **Paths:** `src/view.ts`, `index.ts`; `test/view.test.ts` additions.
- **Read:** Engine contract, Game log hidden redaction.
- **Contract:** `redactEventsFor` filters supplied events by visibility/viewers and omitted cause chains; multi-viewer owner-only payloads are conservatively omitted.
- **Acceptance:** no hidden nested payload/cause leak; sole owner sees private event; full replay remains privileged; diff under 300 lines.
- **Test/out:** root checks; no online sync.

### 1.8 Step 1 integration — NOT STARTED

- **Paths:** `test/core-replay.test.ts`; exports only if required.
- **Contract:** end-to-end initialize, legal attribute/zone/shuffle moves, rejection, views, and replay.
- **Acceptance:** direct/replay equality and all root checks/review pass.
- **Out:** steps 2–7.

## Later steps

Plan each only after its predecessor passes: **2 Editor; 3 Phases/timing/core rules; 4 Effect templates/interpreter/setup; 5 Card text/icon parser; 6 MCTS then scripted bots; 7 Online rooms/chat.**
