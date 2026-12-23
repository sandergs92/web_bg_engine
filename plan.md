# Build plan

Follow `design_doc.md` build order strictly. Do not begin a later step until the current step's full tests, typecheck, lint, and review pass. Each worker task must read `context.md`, this file, `design_doc.md`, and `AGENTS.md`.

## Step 1 — Engine core

### 1.1 Tooling and foundational JSON/random contracts — DONE
- **Paths:** root `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.base.json`, `eslint.config.js`, `.gitignore`; `packages/engine/package.json`, `packages/engine/tsconfig.json`, `packages/engine/src/types.ts`, `packages/engine/src/random.ts`, `packages/engine/src/index.ts`; `packages/engine/test/random.test.ts`.
- **Read first:** design sections Architecture, Data model, Engine contract; AGENTS rules; R15 for stable IDs/Unicode.
- **Required contract:** export strict plain-JSON types for `Project`, `GameState`, seats, components, zones, attributes, moves, events, and `ApplyResult`; export function-type contracts for `apply(state, move)`, `legalMoves(state, player)`, and `viewFor(state, player)` (runtime implementations come in later tasks, with no stubs); export deterministic seeded generator helpers whose state is JSON and stored in `GameState`.
- **Acceptance:** npm workspace commands work; strict typecheck/lint pass; PRNG tests prove same seed/state gives same sequence, different seeds diverge, state transitions are explicit, and generated values are reproducible after JSON round-trip. No UI/network/game-specific concepts.
- **Test:** `npm test --workspace @web-bg/engine && npm run typecheck && npm run lint`.
- **Out of scope:** zone behavior, move execution, views, editor, parser, bots, server.
- **Attempts:** 2. **Attempt 1 review failure:** P1 `PlayerView` exposed `project`/layout data and required an unavailable event stream; P2 `randomInteger` used biased scaling. Attempt 2 added an explicit state-only view DTO, external event-redaction contract, uniform rejection sampling, and rejection/boundary tests. Independent tests/typecheck/lint and re-review passed; merge verdict OK.

### 1.2 Layout instantiation and initial state — DONE
- **Paths:** `packages/engine/src/types.ts`, `packages/engine/src/state.ts`, `packages/engine/src/index.ts`; `packages/engine/test/state.test.ts`.
- **Read first:** design Data model; Projects and components; Table, zones and layouts; build step 1; R7, R8, R15.
- **Required contract:** export `initializeGame(project, layoutId, seats, seed): ApplyResult`. Clone the selected project/layout into self-contained JSON state; validate unique IDs, references, hard supply quantities, grid placements, and exactly one starting zone per component. Expand each per-seat zone template to one copy per seat using ID `${templateZoneId}::${seatId}`; resolve a starting placement to a per-seat copy by the component's `owner`, rejecting ambiguous unowned placements rather than guessing. Preserve table/board/component hosts and adjacency metadata. Emit a public `game.initialized` event with the layout/seed cause data. Do not run setup scripts yet.
- **Acceptance:** tests cover shared and per-seat copies, deterministic IDs, nested host references, invalid references/supply/ambiguous placements, input immutability, JSON round-trips, and identical initialization results/events for identical inputs. Event-stream replay integration is covered by task 1.4.
- **Test:** `npm test --workspace @web-bg/engine && npm run typecheck && npm run lint`.
- **Out of scope:** zone mutations, general moves/attributes, setup effects, player redaction, phases/parser/UI.
- **Attempts:** 3. **Attempt 1:** worker timed out; attempt 2 passed independent checks. **Attempt 2 review BLOCK:** missing component-state validation and malformed derived-adjacency acceptance. Attempt 3 added kind-specific reference checks and regressions. Independent root tests (21), typecheck, lint, diff check, and reviewer re-review all passed; merge verdict OK.

### 1.3 Nested zones and typed zone operations — DONE
- **Paths:** `packages/engine/src/zones.ts`, `packages/engine/src/types.ts` only for required contract corrections, `packages/engine/src/index.ts`; `packages/engine/test/zones.test.ts`.
- **Read first:** design Table, zones and layouts; Engine contract; Game log; build step 1; R7, R8, R13.
- **Required contract:** implement pure zone queries and an internal `resolveZoneMove(state, move): ApplyResult` for the core `component.move` move (`payload`: `componentId`, `toZoneId`, nullable `position` and `cell`). The internal resolver throws descriptive errors for invalid moves; task 1.4's public `apply` will translate them to `move.rejected` rollback results. Support ordered stack/row/track/hand placement (position 0 is first/top), unordered pool membership, grid cells with ordered stacks (occupancy alone is valid; null/negative/fractional cells are invalid), per-seat hand access, symmetric direct adjacency/role queries, and host-child travel. Reject missing zones/components, wrong-seat hand access, and cycles where a component would enter its own descendant zone. Emit cause-linked `component.moved` events for every actual mutation; a no-op is rejected rather than silently changing state. Event visibility is the most restrictive of source/target: hidden-from-all wins, then owner-only with the affected zone owners as viewers, otherwise public.
- **Acceptance:** tests cover every zone type, nested host travel, descendant-cycle prevention, per-seat access, direct adjacency and granted roles, ordering/cells, event causality, input purity, and deterministic JSON results.
- **Test:** `npm test --workspace @web-bg/engine && npm run typecheck && npm run lint`.
- **Out of scope:** generic apply dispatch, attributes/costs/random actions, derived adjacency, prompts/timing, views, UI/network.
- **Attempts:** 2. **Attempt 1:** worker timed out while adding tests; attempt 2 added regressions and confirmed completion. Independent root tests (32), typecheck, lint, diff-check, and reviewer all passed; merge verdict OK with no findings.

### 1.4 Transactional apply, attributes, random actions, and replay — NOT STARTED
- **Paths:** `packages/engine/src/apply.ts`, `packages/engine/src/events.ts`, `packages/engine/src/index.ts`; `packages/engine/test/apply.test.ts`, `packages/engine/test/replay.test.ts`.
- **Read first:** design Engine contract; Core rules (Costs); Game log; build step 1; R7, R8.
- **Required contract:** implement pure `apply(state, move)` using prior types; dispatch zone moves and game/seat/component attribute changes; validate actor/zone/cost/choice; emit cause-linked events for every mutation; implement seeded shuffle/draw/roll/state randomness; rejected required moves roll back all game data and emit only `move.rejected` per `context.md`; expose deterministic replay from an initial state and accepted move stream, with event-stream consistency checks.
- **Acceptance:** tests prove input state is never mutated, identical inputs produce identical output, insufficient costs/refused choices spend nothing, event sequence/cause/visibility are correct, random actions replay exactly, and every mutation has a corresponding event.
- **Test:** `npm test --workspace @web-bg/engine && npm run typecheck && npm run lint`.
- **Out of scope:** prompts/timing windows, standing rules/modifiers, parser, bots, UI/network.
- **Attempts:** 0. **Failure output:** none.

### 1.5 Legal moves and per-player views — NOT STARTED
- **Paths:** `packages/engine/src/legal.ts`, `packages/engine/src/view.ts`, `packages/engine/src/index.ts`; `packages/engine/test/view.test.ts`, `packages/engine/test/legal.test.ts`.
- **Read first:** design Engine contract; Table, zones and layouts (visibility/roles); Players, bots and online play; Game log; build step 1; R13.
- **Required contract:** implement `legalMoves(state, player)` for currently available core moves and `viewFor(state, player)` for public/owner-only/hidden-from-all zones and component faces/state/attributes using the explicit redacted `PlayerView` DTO. Implement `redactEventsFor(events, state, player)` for a supplied event stream. Full local log remains available through an explicit privileged replay/log path, not by weakening player views.
- **Acceptance:** tests prove hidden information and hidden events cannot leak through nested records or payloads; owners see their hands; hidden-from-all stays redacted; legal moves exclude wrong actors, illegal targets, and unaffordable costs; views are JSON and deterministic.
- **Test:** `npm test --workspace @web-bg/engine && npm run typecheck && npm run lint`.
- **Out of scope:** prompt answers/timing, hidden-information bot sampling, editor, online sync.
- **Attempts:** 0. **Failure output:** none.

### 1.6 Step 1 integration and event-stream replay verification — NOT STARTED
- **Paths:** `packages/engine/test/core-replay.test.ts`; `packages/engine/src/index.ts` only if exports need correction; `context.md`/`progress.md` only by orchestrator.
- **Read first:** all step 1 references and existing public exports.
- **Required contract:** no new subsystem; add an end-to-end fixture that initializes a layout, performs legal attribute/zone/random moves, rejects an invalid transaction, creates seat-specific views, and replays the complete stream.
- **Acceptance:** full and redacted event-stream replays are deterministic; final state equals direct application; step 1 root tests/typecheck/lint all pass; reviewer finds no design-contract violations.
- **Test:** `npm test && npm run typecheck && npm run lint`.
- **Out of scope:** features belonging to steps 2–7.
- **Attempts:** 0. **Failure output:** none.

## Later steps

Steps 2–7 will be broken into small tasks in this file only after the preceding step passes, preserving the required build order: Editor; Phases/timing/core rules; Effect templates/interpreter/setup; Card text/icon parser; MCTS then scripted bots; Online rooms/chat.
