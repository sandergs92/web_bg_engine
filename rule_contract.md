# Step 3 rule contract (unattended decision record)

`design_doc.md` is the source of truth. This contract fills its unspecified JSON/runtime details and does not execute generated code. Step 3 implements only the primitive rule runtime below. Step 4 adds Blockly workspaces, full template compilation/validation, and setup scripts.

## Expressions

All expressions are plain JSON with a string `kind`.

- Values: `literal {value}`, `attribute {holder,attributeId}`, `zoneCount {zoneId}`, `components {zoneId}` (ID array), `seats` (ID array), `derived {derivedValueId}`, `eventCount {eventType,turnOnly}`, `activeSeat`, `currentPhase`, and `item`.
- Holders are existing game/seat/component holders plus `{kind:"item"}`. `components` sets item kind to component and `seats` sets it to seat for `most`/`ties` evaluation.
- Comparisons: `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, each with two `args`.
- Logic: `and`/`or` with `args`, and `not` with `arg`.
- Arithmetic: `add`, `sub`, `mul`, `div` with two `args`. Numeric results must be safe integers; division must be exact and nonzero.
- Queries: `count`/`sum` with `of`; `most`/`ties` with `of` and `by`. `of` returns an array. `by` is evaluated per item and must return a safe integer. `most` returns all items tied for the maximum; `ties` returns whether that result has more than one item. `item` is valid only in `by`.
- Evaluation is pure and deterministic. Type errors, unknown IDs/kinds, division by zero, unsafe numbers, and derived cycles throw. A player projection marks a derived value hidden if evaluation touches information that player cannot see; hidden derived values are omitted rather than leaked.

## Effects and triggers

`EffectNode` is one of:

- `noop`.
- `sequence {nodes:EffectNode[]}`.
- `if {condition:Expression,then:EffectNode,else?:EffectNode}`.
- `moveComponent {componentId,toZoneId,position:number|null,cell:CellAddress|null}`.
- `setAttribute {holder,attributeId,value:Expression}`.
- `transferAttribute {fromHolder,fromAttributeId,toHolder,toAttributeId,amount:Expression}`.
- `shuffle {zoneId}`.
- `prompt {seatId:Expression,prompt:string,required:boolean,options:CoreActionMove[]}`.
- `startModifier {modifier:ModifierTemplate}`.
- `endModifier {modifierId:Expression}`.
- `endGame {reason:string}`.

`CoreActionMove` is `{type:string,payload:JsonObject}`. It is a complete finite move alternative; legal-move generation assigns actor and a deterministic action/index ID. No wildcard move is invented.

`EffectTemplateDefinition` uses `compiled:EffectNode`, required `sourceId`, and optional `trigger {eventType,timing:"when"|"after",optional:boolean,order:number,condition?:Expression}`. `eventType` is a move type, `phase`, or `any`. Mapped component clauses, icons, and keyword IDs referencing the template are trigger sources. Authored `order` wins. Ties prompt the active seat to choose the next effect one at a time.

`ModifierTemplate` contains `id`, `sourceId` (component/seat source), `ruleId`, `ruleSourceId`, `scope`, `duration`, and `value`. `duration:source` also requires `sourceZoneId`; it expires when that component leaves the zone. `duration:event` expires after the named event type. `duration:sequence` retains the legacy absolute end sequence. New `duration:events {count}` expires after that many subsequent events.

## Authored rules and phases

- `DerivedValueDefinition`: existing `formula` becomes `Expression`; add required `sourceId`.
- `CoreActionDefinition`: `condition` and `cost` become `Expression`; add required `sourceId`, `moves:CoreActionMove[]`, and `budgetExempt:boolean`.
- `StandingRuleDefinition`: `condition` becomes `Expression`; add required `sourceId`; `effectTemplateId` selects the compiled effect.
- `PhaseDefinition`: `active` and `endCondition` become `Expression`; add required `sourceId`, `kind:"setup"|"round"|"phase"|"turn"|"step"|"end"`, `nextPhaseId:EntityId|null`, and optional `actionBudget:number` (nonnegative safe integer). Non-end phases require an existing `nextPhaseId`; end phases use null. Parent IDs define nesting and must be acyclic. Exactly one root (`parentId:null`) is required when phases exist. Next-phase cycles are allowed for rounds.
- `Project.scoring?: {sourceId,score:Expression,endReason:string}` and `Project.ruleConfig?: {maxAutomaticIterations:number}`. New phase-based projects require scoring and at least one end phase. The default automatic iteration cap is 100 and is designer-overridable; exceeding it rejects the move atomically.
- Every new authored rule/template/phase/scoring record requires a `sourceId` registered in `rulebook.sources`. Legacy empty collections remain valid. Legacy runtime modifier records may omit `ruleSourceId`; new modifier templates require it.

## Runtime state and metadata

New optional `GameState` fields (legacy hand-built states use defaults): `turn` (default 1), `turnEvents` and `eventHistory` (default `[]`), `status:"playing"|"ended"` (default playing), `scores:Record<SeatId,number>` (default `{}`), `ranking:SeatId[]` (default `[]`), and `endReason:string|null` (default null). New initialization writes all of them. `turnEvents` contains only the current turn; `eventHistory` contains the full authoritative stream. Entering a `turn` phase increments `turn`, emits `turn.changed`, and starts a fresh `turnEvents` containing that event.

`PendingDecision` gains optional `required` (default true) and `continuation`. `MoveContinuation` contains `originalState`, `move`, `stage:"when"|"resolver"|"after"`, `windowId`, and `queue:QueuedEffect[]`. `originalState.continuation` is absent to avoid recursive nesting. `QueuedEffect` gains `order` and optional `sourceComponentId`.

Every public apply attempt consumes exactly one `nextMoveSequence`, including attempts that later prompt or reject. `beginAttempt` performs that increment before windows/effects. Resolvers accept `countMove=false` for public/automatic calls; their direct-call default remains true for compatibility. `acceptMove` and `rejectMove` accept `moveAlreadyCounted` so public apply never double-counts. Internal effect resolvers never increment move sequence.

Sequence-bearing windows, decisions, and modifiers are created only AFTER `acceptMove` inserts the move envelope. Resolvers must not create sequence-bearing records before that point, so no backward remapping is needed. Every emitted event advances `nextEventSequence` and is appended to `eventHistory` and the current `turnEvents` exactly once.

## Apply/window order

1. Validate structure/actor; early validation failure uses ordinary `rejectMove` and consumes one move sequence.
2. `beginAttempt` increments move sequence once. Open the `when` window and emit `window.opened`; queue matching triggered effects in authored order.
3. Resolve the `when` queue, including required/optional prompts and active-seat order ties, then emit `window.closed`.
4. Dispatch the primitive move with `countMove=false`; call `acceptMove(...,moveAlreadyCounted=true)` to insert `move.applied` and parent resolution events.
5. Open the `after` window, queue/resolve its effects, and emit `window.closed`.
6. Recheck standing rules repeatedly, modifiers, phase end conditions, and scoring before continuing. Entering a turn updates turn memory; entering an end phase finalizes scoring/ranking and sets `status:"ended"`.
7. Any error or required-choice refusal rolls back to `continuation.originalState` (or the pre-attempt state), preserving only sequence metadata and emitting `move.rejected`. Optional decline skips only that effect and resumes. Ended games reject further moves.

`when` effects, including replacements, run before the primitive resolver. `after` effects run after it. Forced effects resolve automatically; optional effects prompt their controller and never resolve automatically. Prompt answers are moves in the tree. A required refusal rolls back the original move; optional decline resumes without that effect.

## Projection and events

- `PlayerView` gains `derivedValues:Record<string,JsonValue>` and `ranking:SeatId[]`. Derived values are evaluated on demand, never stored. Hidden dependencies omit the derived value. Ranking is descending safe-integer score with ties broken by authoritative seat order.
- Modifier projection requires visible source and target records. Window projection includes ID/name/timing/eventSequence/cause but empties `queuedEffects`; the prompted seat alone receives full `pendingDecision` options.
- New public event allowlists use primitive payloads: `window.opened/closed` (`windowId`, `windowName`, `timing`, `moveType`), `effect.queued/resolved` (`effectId`, `clauseId`, `templateId`, `optional`, `order`, `answer`), `phase.exited/entered` (`phaseId`, `kind`, `nextPhaseId`), `derived.changed` (`derivedValueId`, `value`), `modifier.started/ended` (`modifierId`, `ruleId`, `sourceId`), `standingRule.checked` (`ruleId`, `matched`, `iteration`), `score.changed` (`seatId`, `previous`, `value`), `turn.changed` (`previous`, `turn`), and `game.ended` (`reason`, `ranking`). Prompt events are owner-only for the prompted seat.
- Derived/modifier events use the most restrictive visibility of their dependencies. Unknown public event types remain omitted. Object-valued public attribute changes remain omitted under the step-1 policy unless a later schema explicitly approves them.
