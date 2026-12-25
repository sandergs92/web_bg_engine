# Step 3 rule contract

`design_doc.md` is the source of truth. This contract fills unspecified JSON/runtime details, including user-provided revisions, and never executes generated code. Step 3 implements only the primitive rule runtime below. Setup scripts run in step 3; step 4 adds Blockly workspaces and full template compilation/validation.

## Expressions

All expressions are plain JSON with a string `kind`.

- Basic values: `literal {value}`, `attribute {holder,attributeId}`, `zoneCount {zoneId:Expression}`, `components {zoneId:Expression}` (ID array), `seats` (ID array), `derived {derivedValueId}`, `eventCount {eventType,condition?:Expression}`, `activeSeat`, `currentPhase`, and `item`. `activeSeat` evaluates the current phase’s authored `active` expression, so it can return a seat ID or the authored all-seats array; it returns null when there is no current phase/active value.
- Dynamic context: `sourceComponent` (effect source component ID or null), `eventActor` (triggering event actor or null), `eventPayload {path:string[]}` (nested triggering payload value or null), `componentZone {componentId:Expression}`, `componentOwner {componentId:Expression}` (owner or null), `perSeatZone {zoneId:Expression,seatId:Expression}` (required per-seat template; returns `${templateZoneId}::${seatId}`), `nextSeat {seatId:Expression}`, and `previousSeat {seatId:Expression}`. Next/previous wrap cyclically in authoritative seat order; unknown seats throw.
- Component/zone reads: `componentState {componentId}` returns state ID or null; `componentDefinition {componentId}` returns definition ID; `componentTraits {componentId}` returns definition trait IDs in authored order; `componentCell {componentId}` returns `{row,column}` or null; `componentCellRow` and `componentCellColumn` return the corresponding safe-integer coordinate or null; `componentZoneRole {componentId}` returns the current zone definition’s `roleGranted` or null. `adjacentZones {zoneId}` returns deduplicated concrete zone IDs in authoritative zone order. Direct links work in both directions. A derived link is enabled only when its derived value evaluates to boolean true; false/null disables it and other types throw. Unknown IDs and invalid links throw.
- Holders are `EffectHolder`: `{kind:"game"}`, `{kind:"seat",seatId:Expression}`, `{kind:"component",componentId:Expression}`, or `{kind:"item"}`. `components` sets item kind to component and `seats` sets it to seat for query/filter evaluation.
- Comparisons: `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, each with two `args`.
- Logic: `and`/`or` with `args`, and `not` with `arg`.
- Arithmetic: `add`, `sub`, `mul`, `div` with two `args`. Numeric results must be safe integers; division must be exact and nonzero.
- Queries: `count`/`sum` with `of`; `most`/`ties` with `of` and `by`; and `filter {of,by}`. `of` returns an array. `by` is evaluated per item; `most`/`ties` require a safe-integer result and `filter` requires a boolean. `most` returns all items tied for the maximum, `ties` returns whether that result has multiple items, and `filter` returns items whose condition is true. Empty `sum`/`most`/`ties` return 0/`[]`/false. `item` is valid only in `by` and generated-move payloads.
- `eventCount` counts only `GameState.turnEvents` for the current turn. Its optional condition is evaluated once per candidate event with `eventActor` and `eventPayload` rebound to that event, and must return boolean true to count it. The complete authoritative stream remains outside GameState.
- Evaluation is exposed as `evaluateExpression(expression, context):JsonValue`; context carries GameState plus optional item `{kind:"component"|"seat",id}`, source component ID, triggering event, and derived-cycle stack. Evaluation is pure and deterministic and returns JSON values without retaining mutable state references. Type errors, unknown IDs/kinds, invalid per-seat templates, division by zero, unsafe numbers, and derived cycles throw. A player projection marks a derived value hidden if evaluation touches information that player cannot see; hidden derived values are omitted rather than leaked.

### Expression additions (orchestrator, see context.md decisions)

- `item {depth?:number}` and holder `{kind:"item",depth?:number}`: depth 0 (default) is the innermost item, 1 the next enclosing item, and so on. A missing depth throws. This makes "who controls a zone" expressible: per seat, count components whose owner equals the outer item.
- Items are `{kind:"component"|"seat",id}` or `{kind:"value",value:JsonValue}`. Elements of `components`/`cellComponents` are component items, elements of `seats` are seat items, `filter`/`most` keep the item kind of their source, and every other array yields value items. `item` evaluates to the ID or the value. An item holder on a value item throws.
- `at {of,index}`: element of an array, or null when out of range. `of` must be an array and `index` a safe integer. Negative indexes count from the end, so `-1` is the last element.
- `sum {of,by?:Expression}`: with `by`, sums the safe integer evaluated per item; without it, sums the array itself. Empty is 0.
- `parameter {name}`: a parameter of the running effect template (setup step, clause, icon or `template` node), or null when absent.
- `if {condition,then,else}`: `condition` must be boolean; only the chosen branch is evaluated.
- `mod {args}`: safe-integer remainder with a nonnegative result; divisor must be positive.
- `turn`: the current turn number (default 1).
- `answer {path:string[]}`: value inside the payload of the most recent prompt answer in this run, or null. Declining an optional prompt binds `{declined:true}`.
- `cellComponents {zoneId,cell:Expression}`: component IDs in that grid cell in zone order. `cell` must evaluate to `{row,column}`; a non-grid zone throws.
- `hasLegalMove {seatId:Expression}`: true when that seat has at least one available move from a core action in the current phase. The seat must be active, the action's condition true, budget left, its cost payable, and one of its moves accepted by the primitive resolver. Later effects and windows are not simulated. Without phases it covers core actions only. It may not be used, directly or through a derived value or a phase's `active`, in a core action's condition, cost, cost effect or moves: the validator rejects that, and evaluation throws a cycle error as a second guard. Prefer it in phase triggers over standing rules, because it is costly.
- `derived {derivedValueId,seatId?:Expression}` and `DerivedValueDefinition.perSeat?:boolean`: a per-seat formula is evaluated with that seat as item 0 and requires `seatId`; a shared formula forbids it. A derived formula never sees the caller's items, event, source component or answer. The cycle key is `id` or `id::seat`.
- `and`/`or` short-circuit left to right and require booleans. `lt`/`lte`/`gt`/`gte` require safe integers. `eq`/`neq` compare JSON deeply, ignoring object key order.

### Where `eventActor` comes from

Core action conditions, costs and generated moves, and the prompts and effects they start, see the acting (or considered) seat as `eventActor`. This is how "my hand" is written: `perSeatZone(hand, eventActor)`.

## Moves and generated options

`CoreActionMove` is `{type:string,payload:Record<string,Expression>}`. Payload values are evaluated before a move is emitted, producing an ordinary JSON `Move.payload`. Static alternatives use deterministic `actionId:index` IDs.

`GeneratedMoves` is `{of:Expression,move:CoreActionMove}`. `of` must return a finite array. One move is generated per item with item context and deterministic `actionId:generated:index` IDs. `CoreActionDefinition` has `moves:CoreActionMove[]` and optional `generatedMoves:GeneratedMoves`. Prompt effects have `options:CoreActionMove[]` and optional `generatedOptions:GeneratedMoves`. `legalMoves` evaluates both finite sources, assigns the actor, filters illegal/unaffordable options through public apply, and never enumerates unbounded primitive domains.

## Effects and triggers

`EffectNode` is one of:

- `noop`.
- `sequence {nodes:EffectNode[]}`.
- `if {condition:Expression,then:EffectNode,else?:EffectNode}`.
- `moveComponent {componentId:Expression,toZoneId:Expression,position:number|null,cell:CellAddress|null}`.
- `setAttribute {holder:EffectHolder,attributeId,value:Expression}`.
- `transferAttribute {fromHolder:EffectHolder,fromAttributeId,toHolder:EffectHolder,toAttributeId,amount:Expression}`.
- `shuffle {zoneId:Expression}`.
- `prompt {seatId:Expression,prompt:string,required:boolean,options:CoreActionMove[],generatedOptions?:GeneratedMoves,then?:EffectNode}`. The chosen option is executed if its type is a primitive move; then `then` runs with `answer` bound to the option payload.
- `startModifier {modifier:ModifierTemplate}`.
- `endModifier {modifierId:Expression}`.
- `endGame {reason:string}`.
- `replaceEvent {effect:EffectNode|null}`.

Every effect field naming a component, zone, or seat is an Expression, including holder IDs, modifier source/scope IDs, and source-zone IDs. Attribute/rule/template IDs remain stable literal IDs unless explicitly represented by an Expression.

`EffectTemplateDefinition` uses `compiled:EffectNode`, required `sourceId`, and optional `trigger {eventType,timing:"when"|"after",optional:boolean,order:number,condition?:Expression}`. `eventType` is a move type, `phase`, or `any`. Mapped component clauses, icons, and keyword IDs referencing the template are trigger sources. Authored `order` wins. Ties prompt the active seat to choose the next effect one at a time.

`ModifierTemplate` contains `id`, `sourceId:Expression`, `ruleId`, `ruleSourceId`, `scope:EffectModifierScope`, `duration`, `value:Expression`, and optional `sourceZoneId:Expression`. `EffectModifierScope` is `{kind:"all"}`, `{kind:"seat",seatId:Expression}`, `{kind:"component",componentId:Expression}`, or `{kind:"zone",zoneId:Expression}`. `duration:source` requires `sourceZoneId` and expires when that component leaves the zone. `duration:event` expires after the named event type. `duration:sequence` retains the legacy absolute end sequence. `duration:events {count}` expires after that many subsequent events.

### Effect additions

- `repeat {times:Expression,do:EffectNode}`: `times` is a nonnegative safe integer evaluated once. Item 0 is the zero-based index as a value item.
- `forEach {of:Expression,do:EffectNode}`: `of` is evaluated once, then `do` runs per element with that element as item 0.
- `while {condition:Expression,do:EffectNode}`: `condition` is evaluated before every pass and must be boolean.
- Loops nest, may contain prompts, and push onto the item stack, so `item` is valid inside them everywhere, including prompt options. Every pass of every loop counts against `maxAutomaticIterations` for the whole move (or settle, or setup script). Exceeding it rejects the move, or throws during setup.
- `template {effectTemplateId,parameters?:Record<string,Expression>}` runs another template's effect with its own parameters, so a shared step is written once (R11). It ignores that template's trigger. Template references must not form a cycle.
- `moveComponent.position` is null, a nonnegative integer, `"top"`, `"bottom"` or an Expression that evaluates to one of these. The **top of a stack is the last component ID** and position 0 is the bottom; the canvas draws and picks the last component on top. Null means top for ordered zones. `cell` may also be an Expression that evaluates to `{row,column}` or null.
- `shuffle` on a zone with fewer than two components does nothing and is not an error.
- Effects act with the authority of the rules: hand ownership is not checked for moves made by effects, only for moves made by players.
- `endPhase {nextPhaseId?:EntityId}` ends the current phase, whatever its end condition says. Without `nextPhaseId` the phase's own next phase follows; with it, any phase can follow, including an ancestor, which starts it afresh. The request is stored as `GameState.phaseRequest?:{nextPhaseId:EntityId}` with an event `phase.requested {phaseId,nextPhaseId}`, and the last request wins. The rest of the effect still runs. The settle run carries it out after standing rules and before end conditions. If it was made while entering a phase, the children of that phase are not entered. Without a current phase it is an error.
- `endGame` finalizes scoring at once and stops everything else in the run.

### Commit points

A player may take a move back by refusing a required prompt (`decision.decline`), but only until the move has resolved. Then the engine commits, and everything that follows (standing rules, phase changes, effects triggered by phases) runs as a separate **settle** run with no move. Refusing a required prompt in a settle or setup run is a rejected answer. So a player cannot undo a move after seeing what later steps revealed.

### Replacement semantics

`replaceEvent` applies to moves only, including core-action moves in a separate direct `when` trigger before their cost/resolver. It does not apply to phase changes. Using it in `after`, with no trigger, in an `any` or `phase` trigger, in a core-action resolver template, or through a standing-rule reference is a validation error. Phase-triggered effects may react but cannot cancel or replace a phase transition.

- `effect:null` cancels the triggering move. Game data rolls back to `continuation.originalState` (or the pre-attempt state), preserving only sequence metadata and emitting `move.cancelled` with `{moveId,cancelled:true,replacementEffectId:null}`. Costs and the original resolver are not spent.
- A non-null `effect` skips the original resolver and executes that effect instead. The engine emits `move.replaced` with `{moveId,cancelled:false,replacementEffectId}` before replacement events, then continues with after windows, standing rules, and scoring.
- `move.cancelled` and `move.replaced` use the original move envelope’s visibility. Failure of a replacement rolls back the entire attempt. Required-choice refusal still rolls back; optional decline skips only the optional effect.

## Authored rules and phases

- `DerivedValueDefinition`: `formula:Expression` and required `sourceId`.
- `CoreActionDefinition`: `condition` and `cost` are Expressions; required `sourceId`, `moves`, and `budgetExempt:boolean`; optional `generatedMoves`; and optional `effectTemplateId:EntityId|null` (absent/null means no effect). During the original resolver, its effect template resolves immediately after cost payment and before after windows. Effect failure rolls back the entire attempt, including cost. Replacement happens before cost in a separate move `when` trigger.
- **Cost:** `cost` evaluates to null, or a nonnegative safe integer shown to the player. `CoreActionDefinition.costEffect?:EffectNode` performs the payment (`transferAttribute` to the bank or a seat, `moveComponent` to a zone). A cost above 0 without `costEffect` makes the action illegal. Any payment failure makes the whole move roll back.
- **Global triggers:** a template with a `trigger` whose rule source has kind other than `component` is a rulebook rule: it triggers once per matching window with no source component. Templates whose source kind is `component` trigger only through components that reference them.
- **Modifier values:** the latest started modifier that applies wins. By the kind of `ruleId`: derived value, `value` replaces the result; core action, boolean replaces the condition result, or `{condition?:boolean,budgetExempt?:boolean}`; standing rule, boolean replaces the condition result; phase, nonnegative safe integer replaces `actionBudget`; effect template, `false` suppresses it. Seat scope matches the acting seat (or the seat of a per-seat derived value), component scope the source component, zone scope a source component currently in that zone.
- `StandingRuleDefinition`: `condition:Expression`, required `sourceId`, and `effectTemplateId` selecting the compiled effect.
- `PhaseDefinition`: `active` and `endCondition` are `Expression|null`; add required `sourceId`, `kind:"setup"|"round"|"phase"|"turn"|"step"|"end"`, `nextPhaseId:EntityId|null`, and optional `actionBudget:number` (nonnegative safe integer). Non-end phases require an existing `nextPhaseId`; end phases use null. Parent IDs define nesting and must be acyclic. Exactly one root (`parentId:null`) is required when phases exist. Next-phase cycles are allowed for rounds.
- `Project.scoring?: {sourceId,score:Expression,endReason:string}` and `Project.ruleConfig?: {maxAutomaticIterations:number}`. `scoring.score` is evaluated independently once for every seat in authoritative seat order with item context `{kind:"seat",id:seatId}`; `item` therefore returns that seat ID and item holders read that seat. Each result must be a safe integer. Scores are stored by seat and ranking is descending score with ties broken by authoritative seat order. New phase-based projects require scoring and at least one end phase. The default automatic iteration cap is 100 and is designer-overridable; an override must be a positive safe integer. Exceeding it rejects the move atomically.
- Every new authored rule/template/phase/scoring record requires a `sourceId` registered in `rulebook.sources`. Legacy empty collections remain valid. Legacy runtime modifier records may omit `ruleSourceId`; new modifier templates require it.

## Runtime state and metadata

New optional `GameState` fields (legacy hand-built states use defaults): `turn` (default 1), `turnEvents` (default `[]`), `status:"playing"|"ended"` (default playing), `scores:Record<SeatId,number>` (default `{}`), `ranking:SeatId[]` (default `[]`), and `endReason:string|null` (default null). New initialization writes `turn:1`, `turnEvents:[game.initialized]`, `status:"playing"`, `scores:{}`, `ranking:[]`, and `endReason:null`; `phasePointer` is the unique root phase ID or null for legacy empty phases. **There is no `eventHistory` field.** The authoritative full stream stays outside GameState in PlaySession/server/replay storage. `turnEvents` contains only the current turn. Entering a `turn` phase increments `turn`, emits `turn.changed`, and starts a fresh `turnEvents` containing that event.

### Prompts and resuming (replaces the earlier queue-based continuation)

Resolution is deterministic, so a suspended move resumes by **re-running it from its original state with the recorded answers**, not by storing a position inside the effect tree.

- `PendingDecision` gains optional `required` (default true) and `continuation`.
- `MoveContinuation` is `{stage:"setup"|"move"|"settle",originalState:GameState,move:Move|null,entries:ContinuationEntry[],emittedCount:number}`. `move` is set only in stage `move`. For `settle`, `originalState` is the state at the commit point. `originalState` has no `pendingDecision.continuation`.
- `ContinuationEntry` is `{kind:"answer",move:Move}` or `{kind:"rejected",events:GameEvent[]}`. Rejected answers are recorded so that a re-run reproduces the same sequence numbers.
- A re-run produces every event again; `apply` returns only the events after `emittedCount`.
- `decision.decline` (empty payload) declines. On an optional prompt it skips that effect. On a required prompt it rolls the whole move back. During setup a required decline is a rejected answer.
- An answer must match an offered option by actor, type and payload.
- `continuation` is authoritative-only and is always removed from a `PlayerView`.

`QueuedEffect` gains optional `order` (legacy default 0) and optional `sourceComponentId`.

### When the rule runtime applies

A project with no phases, core actions, standing rules, derived values or triggered templates keeps the step 1 behaviour and event shapes exactly: free manual moves, no window events. Any of those collections being nonempty turns the rule runtime on. With phases, only moves produced by a core action listed in the current phase are legal, and only for active seats. Without phases, primitive moves stay legal and core actions are offered as well.

A move belongs to a core action when actor, type and payload equal one of its currently generated moves; move IDs are not trusted. The runtime emits `action.taken {actionId,budgetExempt}` for it.

Entering a phase opens the `when` and `after` windows for `phase`; leaving does not. Trigger expressions see a synthetic event: `eventActor` is the move actor and `eventPayload` reads the move payload. For phase windows the actor is null and the payload is `{phaseId,kind}`.

### Phase flow

- Entering a phase with children immediately enters its first child in authored order. `phasePointer` is always the innermost entered phase.
- After each settled move, end conditions are checked from the outermost ancestor inwards. The first true one exits that phase and everything inside it, then enters its `nextPhaseId`, entering or leaving shared ancestors as needed.
- A null `endCondition` means: end when the action budget is used up, or at once if the phase has neither children nor legal actions. Otherwise only an ancestor ends it.
- Used budget is the number of nonexempt `action.taken` events since the last `phase.entered` for that phase in `turnEvents`.
- The target of `nextPhaseId` may be an ancestor of the current phase. It is then left and entered again.
- `initializeGame` runs the setup script, then enters the root phase and settles.

### Setup and seats

- `LayoutDefinition.setupScript` runs in step 3, in order, after `game.initialized` and before the first phase. Each step runs its template's effect with the step's `parameters`. Setup can read the player count with `count(seats)` and may prompt; `initializeGame` then returns a state with a pending decision. Step 4 only adds the Blockly editing of these templates.
- `Project.seatAttributes?:AttributeDefinition[]`: each seat gets these with their defaults, unless the supplied seat already has a value.
- `Project.seatRange?:{minimum:number,maximum:number}`: `initializeGame` rejects other seat counts, and the editor offers only these.

### Shared outcomes

- `ranking` keeps its order (score descending, then seat order). `GameState.ranks?:Record<SeatId,number>` keeps ties: equal scores share the best rank, so a cooperative result ranks every seat 1.
- A shared rank alone cannot tell a shared win from a shared loss. `ScoringDefinition.result?:Expression` is evaluated per seat like `score` and returns `"win"`, `"loss"` or `"draw"`, stored in `GameState.results?:Record<SeatId,string>`. Without it, a sole rank 1 is a win, a shared rank 1 is a draw and the rest are losses. Bots use `results` and `ranks`.
- `PlayerView` carries `ranks`, `results` and `endReason`.

### Which rule caused an event

- `EventCause` gains optional `rule?:{kind:RuleKind,id:EntityId}` and `componentId?:EntityId|null`. `RuleKind` is `"coreAction"`, `"standingRule"`, `"phase"`, `"effectTemplate"`, `"setupStep"`, `"modifier"` or `"scoring"`.
- Every event emitted while an authored rule runs carries the rule that started it. A core action's cost, move and effect name the core action; a triggered effect names its template; a standing rule, setup step, phase change or score change names itself. Effects reached through a `template` node keep the starting rule.
- `effectId` is the ID of the effect template that is running. For a card, `clauseId` is the clause and `componentId` the card it is on, so together they find the exact text.
- `PlayerView` events keep `rule`. `componentId` is kept only when the viewer can see that component.

### Movement events per viewer

A `component.moved` event records full data. For each viewer, `redactEventsFor` keeps it whole when the viewer can see the source or target zone, and otherwise keeps it with `componentId`, `position` and `cell` set to null. `zone.shuffled` is likewise kept without its order when the zone is hidden from the viewer. This lets every seat follow draws and discards without learning hidden identities.

Every public apply attempt consumes exactly one `nextMoveSequence`, including attempts that later prompt, cancel, replace, or reject. `beginAttempt` performs that increment before windows/effects. Resolvers accept `countMove=false` for public/automatic calls; their direct-call default remains true for compatibility. `acceptMove` and `rejectMove` accept `moveAlreadyCounted` so public apply never double-counts. Internal effect resolvers never increment move sequence.

Sequence-bearing windows, decisions, and modifiers are created only AFTER `acceptMove` inserts the move envelope. Resolvers must not create sequence-bearing records before that point, so no backward remapping is needed. Every emitted event advances `nextEventSequence` and is appended to current `turnEvents` exactly once. The external authoritative session appends the same events to its full stream exactly once.

## Apply/window order

1. Validate structure/actor; early validation failure uses ordinary `rejectMove` and consumes one move sequence.
2. `beginAttempt` increments move sequence once. Open the `when` window and emit `window.opened`; queue matching triggered effects in authored order.
3. Resolve the `when` queue, including replacements, required/optional prompts, generated options, and active-seat order ties, then emit `window.closed`.
4. Unless cancelled/replaced, dispatch the primitive move with `countMove=false`; call `acceptMove(...,moveAlreadyCounted=true)` to insert `move.applied` and parent resolution events. Cancellation emits `move.cancelled`; replacement emits `move.replaced` and replacement events instead.
5. Open the `after` window, queue/resolve its effects, and emit `window.closed`.
6. Recheck standing rules repeatedly, modifiers, phase end conditions, and scoring before continuing. Entering a turn updates current-turn memory; entering an end phase finalizes scoring/ranking and sets `status:"ended"`.
7. Any error or required-choice refusal rolls back to `continuation.originalState` (or the pre-attempt state), preserving only sequence metadata and emitting `move.rejected`. Optional decline skips only that effect and resumes. Ended games reject further moves.

`when` effects, including replacements, run before the primitive resolver. `after` effects run after it. Forced effects resolve automatically; optional effects prompt their controller and never resolve automatically. Prompt answers, including generated options, are moves in the tree. A required refusal rolls back the original move; optional decline resumes without that effect.

## Projection, editor, and events

- `PlayerView` gains optional `derivedValues:Record<string,JsonValue>` (legacy default `{}`), `ranking:SeatId[]` (legacy default `[]`), and `legalMoves:Move[]` (legacy default `[]`); new projection code writes all three. Derived values are evaluated on demand, never stored. Hidden dependencies omit the derived value. Ranking is descending safe-integer score with ties broken by authoritative seat order. Play displays derived values and the current seat’s legal moves, including generated options.
- Modifier projection requires visible source and target records. Window projection includes ID/name/timing/eventSequence/cause but empties `queuedEffects`; the prompted seat alone receives full `pendingDecision` options.
- Design mode gains editors for phases and scoring, core actions (static and generated moves), standing rules, and derived values. Editors emit the same JSON contracts and validate references before applying changes.
- New public event allowlists use primitive payloads: `window.opened/closed` (`windowId`, `windowName`, `timing`, `moveType`), `effect.queued/resolved` (`effectId`, `clauseId`, `templateId`, `optional`, `order`, `answer`), `phase.exited/entered` (`phaseId`, `kind`, `nextPhaseId`), `derived.changed` (`derivedValueId`, `value`), `modifier.started/ended` (`modifierId`, `ruleId`, `sourceId`), `standingRule.checked` (`ruleId`, `matched`, `iteration`), `score.changed` (`seatId`, `previous`, `value`), `turn.changed` (`previous`, `turn`), `game.ended` (`reason`, `ranking`), `move.cancelled` and `move.replaced` (`moveId`, `cancelled`, `replacementEffectId`). Prompt events are owner-only for the prompted seat.
- Derived/modifier events use the most restrictive visibility of their dependencies. Unknown public event types remain omitted. Object-valued public attribute changes remain omitted under the step-1 policy unless a later schema explicitly approves them.
