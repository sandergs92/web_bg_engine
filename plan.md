# Build plan

Only the current build step appears here. History is in `history.md`; worker diffs stay under about 300 changed lines including tests. Step 3 contracts are in `rule_contract.md`.

## Step 3 — Phases, timing windows, and core rules

### 3.1 Rule schemas and reference validation — IN PROGRESS
- **Paths:** `packages/engine/src/types.ts`, `rules-schema.ts`, `state.ts`; rule tests and existing formula fixtures.
- **Read:** `rule_contract.md` Expressions/Effects/Authored rules; design Core rules/R5–R8.
- **Contract:** additive expression/effect/trigger/phase/scoring JSON types, required source references, phase root/parent/next validation, and initialized runtime defaults.
- **Accept:** valid schemas initialize; duplicate/missing refs, parent cycles, invalid budget/cap, and missing scoring fail; legacy empty collections pass; diff under 300 lines.
- **Out:** evaluation/runtime/editor UI.

### 3.2 Expression evaluation and derived values — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`; `test/derived.test.ts`.
- **Read:** `rule_contract.md` Expressions; design Derived values/R7/R13.
- **Contract:** pure typed evaluation for values/comparison/logic/arithmetic/queries/turn memory/derived recursion, with hidden-dependency tracking and cycle errors.
- **Accept:** every operator/query, safe-integer enforcement, exact division, hidden omission, and cycle behavior is tested; diff under 300 lines.
- **Out:** view projection/windows/effects.

### 3.3 Rule-aware player projection — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`; `test/view.test.ts` additions.
- **Read:** `rule_contract.md` Projection; design player views/Game log.
- **Contract:** on-demand derivedValues/ranking, visibility-filtered modifiers, window metadata with emptied queuedEffects, and private prompts only for the prompted seat.
- **Accept:** public/hidden derived values, score ordering/ties, modifier/window redaction, and existing view/redaction tests pass; diff under 300 lines.
- **Out:** event allowlists/replay runtime.

### 3.4 Window and attempt metadata foundation — NOT STARTED
- **Paths:** `packages/engine/src/events.ts`, `apply.ts`, `windows.ts`; `test/windows.test.ts`.
- **Read:** `rule_contract.md` Runtime state/Apply order; design R4/Game log.
- **Contract:** beginAttempt single move counting, moveAlreadyCounted envelope/rejection compatibility, countMove resolver option, window open/queue/close records/events, and turn/event history append exactly once.
- **Accept:** direct legacy metadata tests plus accepted/rejected/prompt attempts, contiguous sequences, no double counting, and exact replay pass; diff under 300 lines.
- **Out:** trigger matching/effect execution/standing rules.

### 3.5 Primitive effect runtime — NOT STARTED
- **Paths:** `packages/engine/src/effects.ts`; `test/effects.test.ts`.
- **Read:** `rule_contract.md` Effects; design effect blocks/R7.
- **Contract:** interpret noop/sequence/if/moveComponent/setAttribute/transferAttribute/shuffle/endGame with internal countMove=false, expression evaluation, cause chains, and atomic errors.
- **Accept:** every node, nested causes, no move-sequence inflation, refused cost rollback, and replay equality pass; diff under 300 lines.
- **Out:** triggers/prompts/modifiers/standing rules/full Blockly.

### 3.6 Trigger queues and prompt continuations — NOT STARTED
- **Paths:** `packages/engine/src/triggers.ts`; `test/triggers.test.ts`.
- **Read:** `rule_contract.md` Effects/Apply order; design R3/R4 and Open decisions.
- **Contract:** mapped clause/icon/keyword trigger matching, authored ordering, active-seat tie choices, forced/optional prompts, required rollback versus optional decline, and continuation resume.
- **Accept:** when-before/after ordering, any-seat prompts, tie choices, required/optional outcomes, and exact replay pass; diff under 300 lines.
- **Out:** core budgets/standing rules/phase scoring.

### 3.7 Core actions and action budgets — NOT STARTED
- **Paths:** `packages/engine/src/core-actions.ts`, `legal.ts`, `apply.ts`; `test/core-actions.test.ts`.
- **Read:** `rule_contract.md` Authored rules; design Core actions/Costs/R7.
- **Contract:** finite authored move alternatives, phase/condition filtering, active-seat enforcement, atomic cost payment, per-turn budgets, and modifier exemptions.
- **Accept:** legal/illegal actors, unaffordable costs, budget exhaustion/exemption, prompt options, and replay pass; diff under 300 lines.
- **Out:** standing rules/modifiers/phase scoring.

### 3.8 Standing rules and modifiers — NOT STARTED
- **Paths:** `packages/engine/src/standing-rules.ts`, `modifiers.ts`; focused tests.
- **Read:** `rule_contract.md` Effects/Authored rules; design Standing rules/Modifiers/R7.
- **Contract:** repeated post-event condition checks to the configurable cap, modifier start/end/scope/value application, and source-zone/event/event-count expiry.
- **Accept:** repeated resolution order, cap rollback, all scopes/durations, event logs, and replay pass; diff under 300 lines.
- **Out:** phase transitions/scoring.

### 3.9 Phase flow, end conditions, scoring, and turn memory — NOT STARTED
- **Paths:** `packages/engine/src/phases.ts`; `test/phases.test.ts`.
- **Read:** `rule_contract.md` Authored rules/Runtime state; design Phases/Core rules.
- **Contract:** active-seat evaluation, authored next-phase transitions, end-phase finalization, per-event scoring/ranking, and turn/event history reset.
- **Accept:** nested flow, active moves, end/replay determinism, score ties, turn-only event queries, and ended-move rejection pass; diff under 300 lines.
- **Out:** final projection/integration.

### 3.10 Event projection and replay integration — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`, `replay.ts`, `apps/editor/src/playSession.ts`; `test/step3-replay.test.ts`.
- **Read:** `rule_contract.md` Projection/events; design Game log/replay.
- **Contract:** allowlist/project step-3 events with visibility and primitive payloads, preserve nested causes/redaction, and replay full rule runtime streams exactly.
- **Accept:** every new event type’s visibility/payload, hidden-cause pruning, session replay equality, and all root checks pass; diff under 300 lines.
- **Out:** final step review/editor authoring UI.

### 3.11 Step 3 integration and review — NOT STARTED
- **Paths:** `packages/engine/test/step3-integration.test.ts`.
- **Read:** all step 3 contracts and acceptance criteria.
- **Contract:** end-to-end authored phase/action/trigger/standing-rule/modifier/scoring scenario with prompts, rejection, views, and exact replay.
- **Accept:** direct/replay equality, per-seat redaction, transaction rollback, root tests/typecheck/lint/review pass; diff under 300 lines.
- **Out:** steps 4–7.
