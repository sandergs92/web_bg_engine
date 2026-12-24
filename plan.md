# Build plan

Only the current build step appears here. History is in `history.md`; worker diffs stay under about 300 changed lines including tests. Read `rule_contract.md` before every step 3 task. `decisions.md` is archive-only and is not read by subagents.

## Completed milestone

- **Step 2b DONE `77dc3ce`:** responsive interface, Design drag/drop and zone geometry, seat-specific Play, readable logs, and personally accepted Playwright screenshots.

## Step 3 — Phases, timing windows, and core rules

- **3.1a-1 DONE `1744577`:** dynamic Expression/EffectHolder and generated-move contracts.
- **3.1a-2 DONE `88e49ff`:** recursive effect/authored-rule/runtime contracts.
- **3.1b DONE `8ea967c`:** recursive reference validation and when-only replacement checks.
- **3.1c DONE `1c201c1`:** phase validation, initialization defaults, and automatic-iteration cap.

### 3.2a-1 Core expression evaluation — IN PROGRESS
- **Paths:** `packages/engine/src/derived.ts`, `index.ts`; `test/derived.test.ts`.
- **Read:** `rule_contract.md` Expressions.
- **Contract:** exported ExpressionContext/evaluateExpression; literal/attribute/holders, zone/component/seat refs, derived/current-turn/active-phase values, component/per-seat/cyclic-seat targets, comparisons/logic/safe arithmetic. Context/query/generated cases may throw until 3.2a-2/3.2b.
- **Accept:** every included variant, exact division, unsafe numbers, unknown targets, active all-seats value, current-turn-only counts, and derived cycles; diff under 300 lines.
- **Out:** item/source/event context, queries/generated moves/view projection/windows/effects.

### 3.2a-2 Context expressions and queries — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`; `test/derived-context.test.ts`.
- **Contract:** sourceComponent/eventActor/eventPayload/item, filter/count/sum/most/ties with component/seat item kinds and empty identities.
- **Accept:** every context/query variant, nested payload paths, filtering/ties, invalid item/types, and immutable results; diff under 300 lines.
- **Out:** generated moves/view projection/windows/effects.

### 3.2b Finite generated move options — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`; `test/generated-moves.test.ts`.
- **Contract:** evaluate static/generated CoreActionMove payloads with actor, deterministic actionId:index and actionId:generated:index IDs, item-aware component/seat contexts, and finite-array enforcement.
- **Accept:** static/generated/prompt-ready generic options, Unicode payloads, invalid scalar sources/types, and deterministic output; diff under 300 lines.
- **Out:** legal-move filtering/view projection/windows/effects.

### 3.3 Rule-aware player projection — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`, `legal.ts`; focused tests.
- **Contract:** on-demand derivedValues/ranking/legalMoves, visibility-filtered modifiers, window metadata with emptied queuedEffects, and private prompts only for the prompted seat.
- **Accept:** public/hidden derived values, generated legal options, score ties, modifier/window redaction, and existing tests pass; diff under 300 lines.
- **Out:** event allowlists/replay runtime.

### 3.4 Window and attempt metadata foundation — NOT STARTED
- **Paths:** `packages/engine/src/events.ts`, `apply.ts`, `windows.ts`; `test/windows.test.ts`.
- **Contract:** beginAttempt single move counting, moveAlreadyCounted compatibility, countMove resolver option, window open/queue/close, and current-turn-only event append with full history external.
- **Accept:** accepted/rejected/prompt attempts, contiguous sequences, no double counting, external full-stream replay, and no eventHistory; diff under 300 lines.
- **Out:** trigger matching/effect execution/standing rules.

### 3.5 Primitive effects and replacement — NOT STARTED
- **Paths:** `packages/engine/src/effects.ts`; `test/effects.test.ts`.
- **Contract:** interpret noop/sequence/if/dynamic move/setAttribute/transfer/shuffle/endGame and replaceEvent, with internal countMove=false, dynamic targets, cause chains, and atomic errors.
- **Accept:** every node, cancellation rollback, replacement resolver skipping/events, nested causes, no move-sequence inflation, and replay equality; diff under 300 lines.
- **Out:** triggers/prompts/modifiers/standing rules/full Blockly.

### 3.6 Trigger queues and prompt continuations — NOT STARTED
- **Paths:** `packages/engine/src/triggers.ts`; `test/triggers.test.ts`.
- **Contract:** mapped clause/icon/keyword triggers, authored ordering, active-seat ties, forced/optional prompts, static/generated options, required rollback versus optional decline, and continuation resume.
- **Accept:** when/after ordering, any-seat prompts, generated answers, tie choices, required/optional outcomes, and exact replay; diff under 300 lines.
- **Out:** core budgets/standing rules/phase scoring.

### 3.7 Core actions and action budgets — NOT STARTED
- **Paths:** `packages/engine/src/core-actions.ts`, `legal.ts`, `apply.ts`; `test/core-actions.test.ts`.
- **Contract:** static/generated finite move alternatives, phase/condition filtering, active-seat enforcement, atomic costs, per-turn budgets, and modifier exemptions.
- **Accept:** legal/illegal actors, generated options, unaffordable costs, budget exhaustion/exemption, prompt options, and replay; diff under 300 lines.
- **Out:** standing rules/modifiers/phase scoring.

### 3.8 Standing rules and modifiers — NOT STARTED
- **Paths:** `packages/engine/src/standing-rules.ts`, `modifiers.ts`; focused tests.
- **Contract:** repeated post-event checks to the configurable cap and dynamic modifier start/end/scope/value application with source-zone/event/event-count expiry.
- **Accept:** repeated resolution order, cap rollback, dynamic scopes/targets, all durations, event logs, and replay; diff under 300 lines.
- **Out:** phase transitions/scoring.

### 3.9 Phase flow, end conditions, scoring, and turn memory — NOT STARTED
- **Paths:** `packages/engine/src/phases.ts`; `test/phases.test.ts`.
- **Contract:** active-seat evaluation, authored next-phase transitions, end-phase finalization, per-event scoring/ranking, and current-turn-only event memory/reset with full history external.
- **Accept:** nested flow, active moves, end/replay determinism, score ties, current-turn queries, external full-stream replay, and ended-move rejection; diff under 300 lines.
- **Out:** final projection/integration.

### 3.10 Event projection and replay integration — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`, `replay.ts`, `apps/editor/src/playSession.ts`; `test/step3-replay.test.ts`.
- **Contract:** allowlist/project step-3 events with visibility and primitive payloads, preserve nested causes/redaction, and replay full rule streams while full history remains external.
- **Accept:** every new event type’s visibility/payload, hidden-cause pruning, cancellation/replacement logs, session replay equality, and root checks; diff under 300 lines.
- **Out:** editor authoring UI/final review.

### 3.11a Design phase and scoring editor — NOT STARTED
- **Paths:** `apps/editor/src/PhaseEditor.tsx`, `ScoringEditor.tsx`; focused tests.
- **Contract:** edit phase kind/parent/next/active/end condition/action budget and scoring expression/end reason with reference validation and immutable JSON updates.
- **Accept:** valid nested edits initialize; invalid roots/cycles/refs/expressions fail; diff under 300 lines.

### 3.11b Design core-action and standing-rule editors — NOT STARTED
- **Paths:** `apps/editor/src/CoreActionEditor.tsx`, `StandingRuleEditor.tsx`; focused tests.
- **Contract:** edit conditions/costs/static moves/generated array moves/effect templates and standing-rule conditions/effects with finite option previews and reference validation.
- **Accept:** static/generated previews work; invalid expressions/references fail immutably; diff under 300 lines.

### 3.11c Design derived-value editor — NOT STARTED
- **Paths:** `apps/editor/src/DerivedValueEditor.tsx`; focused tests.
- **Contract:** edit derived names/formulas/sources with dynamic expression building, reference validation, and per-seat preview without storing derived values.
- **Accept:** dynamic formulas evaluate in preview; hidden dependencies and invalid references are handled; diff under 300 lines.

### 3.12 Play derived values and legal moves display — NOT STARTED
- **Paths:** `apps/editor/src/PlayMode.tsx`, `EditorWorkspace.tsx`; focused tests.
- **Contract:** show current derived values/ranking and current seat’s static/generated legal moves in Play, preserving redaction and session resume.
- **Accept:** displays update after moves, hidden data stays redacted, generated options are selectable, and replay matches; diff under 300 lines.

### 3.13 Step 3 integration and review — NOT STARTED
- **Paths:** `packages/engine/test/step3-integration.test.ts`, `apps/editor/test/step3-editor-replay.test.tsx`.
- **Contract:** end-to-end authored dynamic phase/action/trigger/standing-rule/modifier/scoring scenario with generated options, replacement, prompts, rejection, Design editing, Play projection, and exact external-stream replay.
- **Accept:** direct/replay equality, per-seat redaction, transaction rollback, editor/Play behavior, root tests/typecheck/lint/review pass; diff under 300 lines.
- **Out:** steps 4–7.
