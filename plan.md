# Build plan

History is in `history.md`. Read `rule_contract.md` before every step 3 task. `decisions.md` is archive-only and is not read by subagents. **User decision: split any task that would exceed about 300 changed lines; never compact code or tests to fit.**

## Completed milestone

- **Step 2b DONE `77dc3ce`:** responsive interface, Design drag/drop and zone geometry, seat-specific Play, readable logs, and personally accepted Playwright screenshots.

## Current interface follow-up — step 3 paused

- **2b.7a DONE `6fd63c1`:** unrelated default zones separated; host containment and per-seat template copies preserved.

### 2b.7b Real Design drag/resize browser coverage — IN PROGRESS
- **Paths:** `apps/editor/src/project.ts`, geometry tests.
- **Contract:** use pool `(10,10,300,200)`, stack `(320,10,100,80)`, hand `(10,220,180,100)`, grid `(320,110,150,150)`, and an on-board child pool inside the board. Preserve IDs, hosts, placements, and canonical hit targets.
- **Accept:** unrelated table/child zones are disjoint and the board covers no unrelated zone. Host/containment overlap and identical copies of one per-seat template are intentional exemptions. Existing tests/typecheck/lint pass; grid center is an ordinary valid Play target.

### 2b.7b Real Design drag/resize browser coverage — NOT STARTED
- **Paths:** `apps/editor/test-browser/editor.spec.ts`, Playwright config/artifacts only if needed.
- **Contract:** add real pointer drag of a component onto a zone and pointer resize of a zone; simplify the existing Play move to ordinary canonical targets, removing overlap-avoidance clicks.
- **Accept:** all browser cases pass and retain screenshots; orchestrator personally inspects new Design/Play/drag/resize images before commit.

## Step 3 — Phases, timing windows, and core rules

- **3.1a-1 DONE `1744577`:** dynamic Expression/EffectHolder and generated-move contracts.
- **3.1a-2 DONE `88e49ff`:** recursive effect/authored-rule/runtime contracts.
- **3.1b DONE `8ea967c`:** recursive reference validation and when-only replacement checks.
- **3.1c DONE `1c201c1`:** phase validation, initialization defaults, and automatic-iteration cap.
- **3.2a-1 draft PAUSED:** interrupted for user contract additions; oversized compacted draft will be shelved, not committed.

### 3.1a-3a User component/zone expression contracts — NOT STARTED
- **Paths:** `packages/engine/src/types.ts`, `rules-schema.ts`; expression type/schema tests.
- **Contract:** component state/definition/traits/cell/row/column/zone role/adjacent zones and conditional eventCount, exactly as `rule_contract.md` specifies.
- **Accept:** every new variant round-trips and validates literal/dynamic refs; per-event condition and derived adjacency rules are tested; readable diff under 300 lines.

### 3.1a-3b User core-action/replacement contracts — NOT STARTED
- **Paths:** `packages/engine/src/types.ts`, `rules-schema.ts`; focused type/schema tests.
- **Contract:** optional core-action effectTemplateId and move-only replacement, including core-action resolver, phase, any-trigger, and standing-rule rejection.
- **Accept:** absent effect emits nothing; post-cost semantics are documented; every invalid replacement context fails; readable diff under 300 lines.

### 3.2a-1a Core values and references — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`, focused helpers if needed, `index.ts`; `test/derived.test.ts`.
- **Contract:** readable ExpressionContext/evaluateExpression API; literal/attributes, zone/component/seat refs, currentPhase, component zone/owner, per-seat copies, and cyclic next/previous seat.
- **Accept:** every included variant, Unicode, unknown targets, cloning/immutability, and seat wraparound; readable diff under 300 lines.

### 3.2a-1b Derived values, active phase, and operators — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`; `test/derived-operators.test.ts`.
- **Contract:** derived cycles, basic eventCount, activeSeat/current phase, deep comparisons, boolean logic, and safe exact arithmetic.
- **Accept:** all operators, active all-seats/null, current-turn-only counts, unsafe numbers, and direct/indirect cycles; readable diff under 300 lines.

### 3.2a-2 Context expressions and queries — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`; `test/derived-context.test.ts`.
- **Contract:** sourceComponent/eventActor/eventPayload/item, conditional eventCount, filter/count/sum/most/ties with component/seat item kinds and empty identities.
- **Accept:** every context/query variant, per-event rebinding, nested payload paths, filtering/ties, invalid types, and immutable results; readable diff under 300 lines.

### 3.2a-3 Component/zone read evaluation — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`, focused zone helper if needed; `test/derived-component-zone.test.ts`.
- **Contract:** evaluate all user-added component state/definition/traits/cell/row/column/role and direct/derived adjacent-zone expressions.
- **Accept:** every new variant, null cases, bidirectional/deduplicated concrete adjacency, derived-link enablement, and invalid refs/types; readable diff under 300 lines.

### 3.2b Finite generated move options — NOT STARTED
- **Paths:** `packages/engine/src/derived.ts`; `test/generated-moves.test.ts`.
- **Contract:** static/generated payloads with actor, deterministic IDs, item-aware contexts, and finite-array enforcement.
- **Accept:** static/generated/prompt-ready options, Unicode payloads, invalid sources/types, and deterministic output; readable diff under 300 lines.

### 3.3 Rule-aware player projection — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`, `legal.ts`; focused tests.
- **Contract:** on-demand derivedValues/ranking/legalMoves, visibility-filtered modifiers, emptied window queues, and seat-private prompts.
- **Accept:** hidden dependencies, generated legal options, score ties, redaction, and existing tests pass.

### 3.4 Window and attempt metadata foundation — NOT STARTED
- **Paths:** `packages/engine/src/events.ts`, `apply.ts`, `windows.ts`; `test/windows.test.ts`.
- **Contract:** one move count per attempt, resolver compatibility options, window open/queue/close, and current-turn-only event append.
- **Accept:** accepted/rejected/prompt attempts, contiguous sequences, no double counting, and external full-stream replay.

### 3.5 Primitive effects and move replacement — NOT STARTED
- **Paths:** `packages/engine/src/effects.ts`; `test/effects.test.ts`.
- **Contract:** primitive nodes and move-only replaceEvent with internal countMove=false, dynamic targets, causes, and atomic rollback.
- **Accept:** every node, cancellation/replacement, cost skipping, nested causes, and replay equality.

### 3.6 Trigger queues and prompt continuations — NOT STARTED
- **Paths:** `packages/engine/src/triggers.ts`; `test/triggers.test.ts`.
- **Contract:** authored ordering, active-seat ties, forced/optional prompts, generated options, and continuation resume.
- **Accept:** when/after ordering, generated answers, required/optional outcomes, and exact replay.

### 3.7 Core actions, post-cost effects, and budgets — NOT STARTED
- **Paths:** `packages/engine/src/core-actions.ts`, `legal.ts`, `apply.ts`; `test/core-actions.test.ts`.
- **Contract:** static/generated alternatives, active/phase filtering, atomic costs, optional effect template immediately after cost, budgets/exemptions, and separate move-only replacement.
- **Accept:** effect ordering/failure rollback, legal actors/options, unaffordable costs, budget exhaustion, and replay.

### 3.8 Standing rules and modifiers — NOT STARTED
- **Paths:** `packages/engine/src/standing-rules.ts`, `modifiers.ts`; focused tests.
- **Contract:** repeated post-event checks to cap and dynamic modifier scopes/values/durations.
- **Accept:** resolution order, cap rollback, every duration, event logs, and replay.

### 3.9 Phase flow, per-seat scoring, and turn memory — NOT STARTED
- **Paths:** `packages/engine/src/phases.ts`; `test/phases.test.ts`.
- **Contract:** active/next/end flow without phase replacement; scoring.score once per seat with seat item context; safe scores/ranking and current-turn memory.
- **Accept:** nested flow, winner/tie ordering, score type failures, turn reset, external replay, and ended-move rejection.

### 3.10 Event projection and replay integration — NOT STARTED
- **Paths:** `packages/engine/src/view.ts`, `replay.ts`, `apps/editor/src/playSession.ts`; `test/step3-replay.test.ts`.
- **Contract:** allowlist/project step-3 events with primitive payloads, visibility, nested causes, and external full-stream replay.
- **Accept:** every event type, hidden-cause pruning, move cancellation/replacement logs, and session equality.

### 3.11a Design phase and scoring editor — NOT STARTED
- **Paths:** `apps/editor/src/PhaseEditor.tsx`, `ScoringEditor.tsx`; focused tests.
- **Contract:** immutable phase/scoring JSON editing with reference validation.

### 3.11b Design core-action and standing-rule editors — NOT STARTED
- **Paths:** `apps/editor/src/CoreActionEditor.tsx`, `StandingRuleEditor.tsx`; focused tests.
- **Contract:** conditions/costs/static/generated moves/post-cost effects and standing rules with finite previews.

### 3.11c Design derived-value editor — NOT STARTED
- **Paths:** `apps/editor/src/DerivedValueEditor.tsx`; focused tests.
- **Contract:** dynamic formula/source editing and per-seat preview without storing derived values.

### 3.12 Play derived values and legal moves display — NOT STARTED
- **Paths:** `apps/editor/src/PlayMode.tsx`, `EditorWorkspace.tsx`; focused tests.
- **Contract:** current derived values/ranking/legal moves with redaction, generated option selection, and session resume.

### 3.13a Tic-tac-toe sample JSON structure — NOT STARTED
- **Paths:** `apps/editor/src/samples/tic-tac-toe.json`; focused fixture tests.
- **Contract:** authoritative project JSON only: table, two seats’ marks, 3x3 grid, definitions, and layout. No game logic in TypeScript.

### 3.13b Tic-tac-toe sample rules — NOT STARTED
- **Paths:** `apps/editor/src/samples/tic-tac-toe.json`; focused fixture tests.
- **Contract:** JSON-derived values, alternating legal place moves, mark/state effects, and three-in-a-row detection using contract expressions. Extend contract if inexpressible.

### 3.13c Tic-tac-toe sample phases and scoring — NOT STARTED
- **Paths:** `apps/editor/src/samples/tic-tac-toe.json`; focused fixture tests.
- **Contract:** JSON turn/end phases, win/draw end conditions, per-seat scoring, and winner-first ranking.

### 3.13d Generic editor sample loader — NOT STARTED
- **Paths:** `apps/editor/src/project.ts` or generic sample module, ProjectEditor/App, tsconfig if JSON import requires it; focused tests.
- **Contract:** load the complete sample JSON through generic project UI, with no tic-tac-toe engine/UI special cases.
- **Accept:** sample loads, initializes, and is playable in Design/Play.

### 3.13e Complete JSON game integration — NOT STARTED
- **Paths:** `apps/editor/test/tic-tac-toe-integration.test.ts` and browser smoke test if needed.
- **Contract:** play a complete two-seat game solely from sample project JSON through public engine/editor APIs; alternate turns, win three in a row, rank winner first, and replay exactly.
- **Accept:** direct/replay equality, illegal-move rollback, per-seat redaction, root tests/typecheck/lint/review. Extend contract rather than adding game-specific engine rules.

### 3.13f Step 3 final integration review — NOT STARTED
- Run all unit/browser/build checks and independent review; record any remaining contract gaps before steps 4–7.
