# Build plan

Only the current build step appears here. History is in `history.md`; worker diffs stay under about 300 changed lines including tests. Read `rule_contract.md` before every step 3 task. `decisions.md` is archive-only and is not read by subagents.

## Completed milestone

- **Step 2b DONE `77dc3ce`:** responsive editor/Play interface, Design drag/drop and zone geometry, seat projection and click/drag moves, readable nested log, and Playwright screenshots personally inspected and accepted. Nonblocking notes: small canvas labels and default zone overlaps.

## Step 3 — Phases, timing windows, and core rules

- **3.1a-1 DONE `1744577`:** dynamic Expression/EffectHolder and generated-move contracts with registered formula sources.

- **3.1a-2 DONE `88e49ff`:** recursive effects, authored phase/rule records, continuations, modifier templates, and legacy-compatible runtime/projection fields.

- **3.1b DONE `8ea967c`:** recursive expression/effect validation, registered sources and references, generated-source checks, and when-only replacement validation.

- **3.1c DONE `1c201c1`:** phase graph/next/scoring/budget/cap validation, root pointer, current-turn initialization defaults, and default-100 cap helper.

### 3.2 Dynamic expressions and generated options — IN PROGRESS
- **Paths:** `packages/engine/src/types.ts`; `test/rules-effects-types.test.ts`.
- **Read:** `rule_contract.md` Effects/Authored rules/Runtime state.
- **Contract:** dynamic EffectNode including `replaceEvent`, triggers, modifier templates/scopes, phase/scoring records, continuations, current-turn-only GameState fields, and optional legacy PlayerView derivedValues/ranking/legalMoves fields. No `eventHistory`.
- **Accept:** every effect/rule/runtime record is strict-TS and JSON-round-trippable; legacy optional state/projection fields remain valid and absent optionals emit nothing; diff under 300 lines.
- **Out:** validation/evaluation/runtime/editor UI.

### 3.1b Rule and effect reference validation — NOT STARTED
- **Paths:** `packages/engine/src/rules-schema.ts`, `state.ts`; `test/rules-schema.test.ts`.
- **Read:** `rule_contract.md` Expressions/Effects/Authored rules.
- **Contract:** validate unique IDs, registered sources, dynamic expression/effect kinds and references, generated-move sources, replacement timing, holders/zones/components/derived/templates, and modifier durations.
- **Accept:** valid dynamic records pass; duplicate/missing/unknown refs, invalid generated sources, after-replacement, and malformed durations fail immutably; diff under 300 lines.
- **Out:** phase defaults/evaluation/runtime.

### 3.1c Phase validation and runtime defaults — NOT STARTED
- **Paths:** `packages/engine/src/rules-schema.ts`, `state.ts`; `test/phases-schema.test.ts`.
- **Read:** `rule_contract.md` Authored rules/Runtime state.
- **Contract:** root/parent/next validation, scoring/end requirements, budgets/positive cap with default-100 helper, root phasePointer, and turn 1/current-turn init event/playing/empty score/ranking/null-end defaults without `eventHistory`.
- **Accept:** valid nested phases and round next-cycles initialize; root/parent-cycle/next/scoring/budget/cap failures are atomic; legacy empty phases keep null pointer; diff under 300 lines.
- **Out:** evaluation/runtime/editor UI.

### 3.2 Dynamic expressions and generated options — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`; `test/derived.test.ts`.
- **Read:** `rule_contract.md` Expressions/Moves and generated options.
- **Contract:** evaluate basic/dynamic context expressions, source/event/component/seat targets, per-seat copies, cyclic seat order, filtering, queries, and finite generated moves with item-aware payloads.
- **Accept:** every expression/generated option, safe arithmetic, hidden omission, unknown targets, and derived cycles are tested; diff under 300 lines.
- **Out:** view projection/windows/effects.

### 3.3 Rule-aware player projection — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`, `legal.ts`; focused tests.
- **Read:** `rule_contract.md` Projection/Editor and events.
- **Contract:** on-demand derivedValues/ranking/legalMoves, visibility-filtered modifiers, window metadata with emptied queuedEffects, and private prompts only for the prompted seat.
- **Accept:** public/hidden derived values, generated legal options, score ties, modifier/window redaction, and existing tests pass; diff under 300 lines.
- **Out:** event allowlists/replay runtime.

### 3.4 Window and attempt metadata foundation — NOT STARTED
- **Paths:** `packages/engine/src/events.ts`, `apply.ts`, `windows.ts`; `test/windows.test.ts`.
- **Read:** `rule_contract.md` Runtime state/Apply order.
- **Contract:** beginAttempt single move counting, moveAlreadyCounted compatibility, countMove resolver option, window open/queue/close, and current-turn-only event append with full history external.
- **Accept:** legacy metadata tests plus accepted/rejected/prompt attempts, contiguous sequences, no double counting, external full-stream replay, and no `eventHistory`; diff under 300 lines.
- **Out:** trigger matching/effect execution/standing rules.

### 3.5 Primitive effects and replacement — NOT STARTED
- **Paths:** `packages/engine/src/effects.ts`; `test/effects.test.ts`.
- **Read:** `rule_contract.md` Effects/Replacement semantics.
- **Contract:** interpret noop/sequence/if/dynamic move/setAttribute/transfer/shuffle/endGame and `replaceEvent`, with internal countMove=false, dynamic targets, cause chains, and atomic errors.
- **Accept:** every node, cancellation rollback, replacement resolver skipping/events, nested causes, no move-sequence inflation, and replay equality pass; diff under 300 lines.
- **Out:** triggers/prompts/modifiers/standing rules/full Blockly.

### 3.6 Trigger queues and prompt continuations — NOT STARTED
- **Paths:** `packages/engine/src/triggers.ts`; `test/triggers.test.ts`.
- **Read:** `rule_contract.md` Effects/Apply order/Moves and generated options.
- **Contract:** mapped clause/icon/keyword triggers, authored ordering, active-seat ties, forced/optional prompts, static/generated options, required rollback versus optional decline, and continuation resume.
- **Accept:** when-before/after ordering, any-seat prompts, generated answers, tie choices, required/optional outcomes, and exact replay pass; diff under 300 lines.
- **Out:** core budgets/standing rules/phase scoring.

### 3.7 Core actions and action budgets — NOT STARTED
- **Paths:** `packages/engine/src/core-actions.ts`, `legal.ts`, `apply.ts`; `test/core-actions.test.ts`.
- **Read:** `rule_contract.md` Authored rules/Moves and generated options.
- **Contract:** static/generated finite move alternatives, phase/condition filtering, active-seat enforcement, atomic costs, per-turn budgets, and modifier exemptions.
- **Accept:** legal/illegal actors, generated options, unaffordable costs, budget exhaustion/exemption, prompt options, and replay pass; diff under 300 lines.
- **Out:** standing rules/modifiers/phase scoring.

### 3.8 Standing rules and modifiers — NOT STARTED
- **Paths:** `packages/engine/src/standing-rules.ts`, `modifiers.ts`; focused tests.
- **Read:** `rule_contract.md` Effects/Authored rules.
- **Contract:** repeated post-event checks to the configurable cap and dynamic modifier start/end/scope/value application with source-zone/event/event-count expiry.
- **Accept:** repeated resolution order, cap rollback, dynamic scopes/targets, all durations, event logs, and replay pass; diff under 300 lines.
- **Out:** phase transitions/scoring.

### 3.9 Phase flow, end conditions, scoring, and turn memory — NOT STARTED
- **Paths:** `packages/engine/src/phases.ts`; `test/phases.test.ts`.
- **Read:** `rule_contract.md` Authored rules/Runtime state.
- **Contract:** active-seat evaluation, authored next-phase transitions, end-phase finalization, per-event scoring/ranking, and current-turn-only event memory/reset with full history external.
- **Accept:** nested flow, active moves, end/replay determinism, score ties, current-turn event queries, external full-stream replay, and ended-move rejection pass; diff under 300 lines.
- **Out:** final projection/integration.

### 3.10 Event projection and replay integration — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`, `replay.ts`, `apps/editor/src/playSession.ts`; `test/step3-replay.test.ts`.
- **Read:** `rule_contract.md` Projection/Editor and events.
- **Contract:** allowlist/project step-3 events with visibility and primitive payloads, preserve nested causes/redaction, and replay full rule streams while full history remains external.
- **Accept:** every new event type’s visibility/payload, hidden-cause pruning, cancellation/replacement logs, session replay equality, and all root checks pass; diff under 300 lines.
- **Out:** editor authoring UI/final review.

### 3.11a Design phase and scoring editor — NOT STARTED
- **Paths:** `apps/editor/src/PhaseEditor.tsx`, `ScoringEditor.tsx`; focused tests.
- **Read:** `rule_contract.md` Authored rules/Projection, editor; design Phases/Core rules.
- **Contract:** edit phase kind/parent/next/active/end condition/action budget and scoring expression/end reason with reference validation and immutable JSON updates.
- **Accept:** valid nested phase/scoring edits initialize; invalid roots/cycles/refs/expressions fail; diff under 300 lines.
- **Out:** other rule editors/Play projection.

### 3.11b Design core-action and standing-rule editors — NOT STARTED
- **Paths:** `apps/editor/src/CoreActionEditor.tsx`, `StandingRuleEditor.tsx`; focused tests.
- **Read:** `rule_contract.md` Moves and generated options/Authored rules.
- **Contract:** edit conditions/costs/static moves/generated array moves/effect templates and standing-rule conditions/effects with finite option previews and reference validation.
- **Accept:** static/generated options preview correctly; invalid expressions/references fail immutably; diff under 300 lines.
- **Out:** derived editor/Play projection.

### 3.11c Design derived-value editor — NOT STARTED
- **Paths:** `apps/editor/src/DerivedValueEditor.tsx`; focused tests.
- **Read:** `rule_contract.md` Expressions/Projection, editor.
- **Contract:** edit derived names/formulas/sources with dynamic expression building, reference validation, and per-seat preview without storing derived values.
- **Accept:** dynamic formulas evaluate in preview; hidden dependencies and invalid references are handled; diff under 300 lines.
- **Out:** Play projection/integration.

### 3.12 Play derived values and legal moves display — NOT STARTED
- **Paths:** `apps/editor/src/PlayMode.tsx`, `EditorWorkspace.tsx`; focused tests.
- **Read:** `rule_contract.md` Projection, editor and events; design player views/Core actions.
- **Contract:** show current derived values/ranking and current seat’s static/generated legal moves in Play, preserving redaction and session resume.
- **Accept:** derived/legal displays update after moves, hidden data stays redacted, generated options are selectable, and replay still matches; diff under 300 lines.
- **Out:** final integration.

### 3.13 Step 3 integration and review — NOT STARTED
- **Paths:** `packages/engine/test/step3-integration.test.ts`, `apps/editor/test/step3-editor-replay.test.tsx`.
- **Read:** all step 3 contracts and acceptance criteria.
- **Contract:** end-to-end authored dynamic phase/action/trigger/standing-rule/modifier/scoring scenario with generated options, replacement, prompts, rejection, Design editing, Play projection, and exact external-stream replay.
- **Accept:** direct/replay equality, per-seat redaction, transaction rollback, editor/Play behavior, root tests/typecheck/lint/review pass; diff under 300 lines.
- **Out:** steps 4–7.
