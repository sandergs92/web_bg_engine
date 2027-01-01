# Rule contract

The JSON and runtime contract for phases, timing windows and core rules. `design_doc.md` is the source of truth; this document fills in what it leaves open. `runtime_design.md` says where the code lives.

Nothing here executes generated code. Blockly workspaces and full template compilation belong to step 4.

## 1. Expressions

An expression is plain JSON with a string `kind`. `evaluateExpression(expression, context)` is pure and deterministic and returns JSON. The result may share parts with the state and is as immutable as the state; copy it before changing it. Unknown IDs, wrong types, unsafe numbers and cycles throw.

### Values and context

| Kind | Result |
| --- | --- |
| `literal {value}` | The JSON value; numbers must be safe integers |
| `attribute {holder,attributeId}` | An attribute's value; `attributeId` is the definition ID |
| `derived {derivedValueId,seatId?}` | A derived value; see "Derived values" |
| `turn` | Current turn number, default 1 |
| `currentPhase` | Innermost entered phase ID, or null |
| `activeSeat` | The current phase's `active`: a seat ID, an array of seat IDs, or null |
| `item {depth?}` | The current item; see "Items" |
| `sourceComponent` | The component an effect comes from, or null |
| `eventActor` | The seat behind the triggering event, or null |
| `eventPayload {path}` | A value inside the triggering event's payload, or null |
| `answer {path}` | A value inside the latest prompt answer of this run, or null; `{declined:true}` after a declined optional prompt |
| `parameter {name}` | A parameter of the running effect template, or null |
| `hasLegalMove {seatId}` | Whether that seat has an available move; see below |

Paths are string arrays. They read own properties and array indexes only.

In core action conditions, costs and generated moves, and in the effects they start, `eventActor` is the acting or considered seat. "My hand" is `perSeatZone(hand, eventActor)`.

### Reading the table

- **Zones:** `components {zoneId}` and `zoneCount {zoneId}`; `cellComponents {zoneId,cell}` for one grid cell, where `cell` gives `{row,column}`; `perSeatZone {zoneId,seatId}` for a seat's copy of a per-seat zone; `adjacentZones {zoneId}`.
- **Cells of a grid** with a set size: `cells {zoneId}` lists them row by row, without missing ones. `adjacentCells {zoneId,cell,axis?}` lists the cells that share an edge with one: up to four in a square grid, up to six in a hex grid. With `axis` only the two along one line: 0 is along the row; the others follow by turning, 0 to 2 in a hex grid, 0 to 3 in a square one, where 1 and 3 are the diagonals. A cell that is missing or outside has no neighbours. Which cells and zones are neighbours is public. `cellAt {row,column}` makes an address from two whole numbers; it may lie outside. `cellRow {cell}` and `cellColumn {cell}` read one. Cells are value items `{row,column}`; rows count from the top and columns from the left, from 0. For a per-player zone `zoneId` is the player's copy.
- **What a piece shows:** `shownValue {componentId}` is the value of the face a die shows, or null when it was never rolled or the face has no value.
- **Components:** `componentZone`, `componentOwner`, `componentState`, `componentDefinition`, `componentTraits`, `componentCell`, `componentCellRow`, `componentCellColumn` and `componentZoneRole`, each with `{componentId}`. `zoneSeat {zoneId}` is the player whose copy of a per-player zone it is, or null. Owner, state, cell, row, column and role can be null.
- **Seats:** `seats`, `nextSeat {seatId}` and `previousSeat {seatId}`. Seat order wraps around.

`adjacentZones` returns concrete zone IDs in state order without duplicates or the zone itself. Links work both ways. A derived link counts when its derived value is true, and not when false or null; any other type throws. A zone that this table layout leaves out is nobody's neighbour.

### Holders and items

A holder is `{kind:"game"}`, `{kind:"seat",seatId}`, `{kind:"component",componentId}` or `{kind:"item",depth?}`.

An item is a component, a seat or a plain value. Depth 0 is the innermost item, 1 the next one out; a missing depth throws. Items come from:

- `by` clauses of `filter`, `sum`, `most` and `ties`
- payloads of generated moves
- the bodies of `repeat` and `forEach`
- per-seat derived values and scoring, where the item is the seat

`components` and `cellComponents` give component items and `seats` gives seat items. `filter` and `most` keep the kind of their source. Every other array gives value items. `item` evaluates to the ID or the value. An item holder needs a component or seat item.

### Operators and queries

- **Comparison:** `eq` and `neq` compare JSON deeply and ignore key order. `lt`, `lte`, `gt` and `gte` need safe integers.
- **Logic:** `and`, `or` (short-circuit) and `not` need booleans. `if {condition,then,else}` evaluates only the chosen branch.
- **Arithmetic:** `add`, `sub`, `mul`, `div` and `mod` on safe integers. Division must be exact. `mod` needs a positive divisor and is never negative.
- **Arrays:** `at {of,index}` counts negative indexes from the end and gives null out of range. `count {of}`, `sum {of,by?}`, `filter {of,by}`, `most {of,by}` (all items tied for the maximum) and `ties {of,by}` (whether there is more than one). Empty input gives 0, `[]` or false.
- **One per kind:** `distinct {of,by}` keeps the first item for each different value of `by`, in order, and the kind of the items.
- **Connected groups:** `groups {of,neighbours}` splits the values of the array `of` into groups that hang together, as a list of lists. `neighbours` is evaluated with each value as item and gives an array of values; neighbours outside `of` do not count, and being neighbours works both ways. Groups and their values keep the order of `of`. It serves cells (`adjacentCells`) and zones (`adjacentZones`) alike. A group is a value item, so `count`, `filter` and `most` work on it.
- **Turn memory:** `eventCount {eventType,condition?}` counts events of the current turn. The condition sees each event as the triggering event.

### Derived values

`DerivedValueDefinition` is `{id,name,formula,sourceId,perSeat?}`. Derived values are evaluated on demand and never stored. With `perSeat`, `seatId` is required and is the formula's item; without it, `seatId` is forbidden. A formula does not see the caller's items, event, source component, answer or parameters. A derived value that depends on itself throws.

With `apply(state, move, { values: "rules" })`, changes are reported only for values whose change a rule can notice: through a trigger on `derived.changed`, an `eventCount` of it, or a modifier that ends after a number of events. An uncertain condition counts as noticing all values. All other values are calculated when a rule reads them. The default `"all"` reports every value.

### `hasLegalMove`

True when the seat is active and a core action of the current phase has its condition true, budget left, a payable cost, and a move the primitive resolver accepts. Later effects and windows are not simulated. Without phases it covers core actions only.

It may not be used, directly or through a derived value or a phase's `active`, in a core action's condition, cost, cost effect or moves. The validator rejects that, and evaluation throws a cycle error as a second guard. It is costly: use it in phase triggers, not in standing rules.

## 2. Authored records

Every record names a `sourceId` registered in `rulebook.sources`.

### Moves and generated moves

`CoreActionMove` is `{type,payload,label?}` with an expression per payload field. `label` is what the player reads on a button; `{field}` in it stands for the readable value of that payload field. It is copied to the generated `Move` and plays no part in matching. Component definitions are public, as is a card list in a rulebook, so a move may name a definition, for example to guess a card; only instances in play are secret. `GeneratedMoves` is `{of,move}`: one move per element of the finite array `of`, with that element as item. IDs are `sourceId:index` for listed moves and `sourceId:generated:index` for generated ones.

### Choosing several pieces for one move

`CoreActionMove.select?` is `{field,of,minimum,maximum,initial?,label?}`. The move is offered once, and the player chooses any subset instead of the engine listing them all.

- `of` gives the component IDs to choose from, `minimum` and `maximum` are expressions giving whole numbers, `initial` the IDs chosen at first (default none). `field` is the payload field that receives the chosen IDs; it may not be in `payload`. `label` is the word for a chosen piece, such as "Keep".
- The offered `Move` has `select: {field,of,minimum,maximum,label?}` with values instead of expressions, and the proposed IDs in the field.
- A player's move belongs to the offered one when everything else is equal and the field holds distinct IDs from `of`, at least `minimum` and at most `maximum`. The order does not matter: the effect sees them in the order of `of`.
- The move is not offered when `of` has fewer than `minimum` pieces, or, for a core action, when `of` names a piece the seat cannot see. `legalMoves` tries it with the proposed choice when that is allowed, else with the first `minimum` pieces.
- Prompt options may have a `select` as well.
- `randomSelection(move, generator)` gives one allowed choice, each with the same chance, for playouts. `allSelections(move)` lists them all, for a bot that compares them.

### Core actions

`CoreActionDefinition` is `{id,name,condition,cost,costEffect?,moves,generatedMoves?,effectTemplateId?,budgetExempt,sourceId}`.

- **Tied to a phase by the phase.** `PhaseDefinition.legalMoveIds` lists core action IDs. An action is available only while a phase that lists it is the current, innermost phase, and only to that phase's active seats. Listing it on a parent phase does not make it available in the children. Without phases, every core action is available to every seat.
- **Recognised by content.** A player's move belongs to an action when its actor, type and payload equal one of the moves the action currently offers. Move IDs are not trusted.
- **Move types** are primitive (`component.move`, `attribute.set`, `attribute.transfer`, `zone.shuffle`) or any custom name. A custom move changes nothing itself; its effect template does the work.
- **Cost.** `cost` is null or the nonnegative amount shown to the player. `costEffect` pays it: to the bank or a seat with `transferAttribute`, to a zone with `moveComponent`. An amount above 0 without `costEffect` makes the action unavailable. When the price depends on the piece chosen in a generated move, `cost` is null: only moves the player can pay are generated, the label names the price from the payload, and `costEffect` pays the price it reads from the piece itself.
- **Effect.** `effectTemplateId` runs right after the move itself.
- **Budget.** Taking an action emits `action.taken {actionId,budgetExempt}`. The number of nonexempt ones since the phase was entered counts against its `actionBudget`.

### Phases

`PhaseDefinition` is `{id,name,kind,parentId,active,legalMoveIds,endCondition,nextPhaseId,actionBudget?,sourceId}` with kind `setup`, `round`, `phase`, `turn`, `step` or `end`.

- There is exactly one root, and parents do not form cycles.
- An `end` phase has no next phase; every other phase has one. Next phases may form cycles.
- A project with phases needs at least one `end` phase and `scoring`.

### Standing rules

`StandingRuleDefinition` is `{id,name,condition,effectTemplateId,sourceId}`. It has no trigger. The engine checks all of them after a move and between phase changes, repeatedly, until none applies.

### Effect templates and triggers

`EffectTemplateDefinition` is `{id,name,textPattern,parameters,workspace,compiled,sourceId,trigger?}`, where `compiled` is an effect. `trigger` is `{eventType,timing,optional,order,equalOrder?,condition?}`. `order` is a whole number or an expression giving one, evaluated for each source like the condition. `equalOrder` is `"ask"` (default) or `"any"`.

| `eventType` | `when` | `after` |
| --- | --- | --- |
| A move type, such as `component.move` or a custom name | yes | yes |
| `phase`: a phase is entered | yes | yes |
| `any`: every move and every phase entry | yes | yes |
| An emitted event: `component.moved`, `component.stateChanged`, `component.rolled`, `attribute.changed`, `attribute.transferred`, `zone.shuffled`, `action.taken`, `phase.exited`, `turn.changed`, `modifier.started`, `modifier.ended`, `score.changed` | no | yes |

`when` and `after` windows open for a player's move and for entering a phase. Changes made by effects open no windows of their own; the last row of the table is how a rule reacts to them.

What the trigger sees as `eventActor` and `eventPayload`:

- for a move, the mover and the move's payload
- for a phase, null and `{phaseId,kind}`
- for an emitted event, that event's actor and payload

Who triggers:

- A template whose source kind is not `component` is a rulebook rule. It triggers once per matching window, with no source component.
- A template whose source kind is `component` triggers once for each component whose definition refers to it through a mapped clause, an icon or a keyword ID equal to the template ID. Components in a zone hidden from all do not trigger. Clause and icon parameters override the template's own.

Resolution order: a lower `order` first. In a tie, the first active seat picks the next effect. Effects whose trigger says `"any"` are not asked about: they resolve in the order of the pieces in the state, rulebook rules first, before those of the same order that ask. Say so only where the order makes no difference. An order calculated from something hidden would tell it by the order of the effects; the events of such a window, and of the effects in it, reach only players who may see everything the order was calculated from. Avoid it where others need to follow what happens. An optional effect asks its controller: the source component's owner, else the event actor, else the first active seat, else the first seat. Forced effects never ask.

### Modifiers

`ModifierTemplate` is `{id,sourceId,ruleId,ruleSourceId,scope,duration,value,sourceZoneId?}`.

- **Scope:** all, a seat, a component or a zone. A seat scope matches the acting seat or the seat of a per-seat derived value. A component scope matches the source component. A zone scope matches a source component in that zone.
- **Duration:** `source` (while the source stays in `sourceZoneId`, which is then required), `event {eventType}` (until that event), `events {count}` (for that many events) or `sequence {endSequence}`.
- **Value,** by the kind of rule in `ruleId`:
  - derived value: replaces the result
  - core action: a boolean replaces the condition, or `{condition?,budgetExempt?}`
  - standing rule: a boolean replaces the condition
  - phase: a nonnegative integer replaces the action budget
  - effect template: `false` suppresses it

The most recently started modifier that applies wins.

### Setup, seats, scoring and limits

- `LayoutDefinition.setupScript` is a list of `{id,effectTemplateId,parameters}`.
- `ZoneDefinition.grid?` is `{rows,columns}` for a rectangular grid zone. The cells divide the zone evenly, and a cell outside them is refused. `grid.cells?` is `"square"` (default) or `"hex"`. In a hex grid the cells have six sides and a corner at the top; every row stands half a cell further to the left than the one above it, so the whole is a slanted board, as large as fits into the zone. A cell's neighbours are the two in its row, the cells of the same and the previous column in the row above, and the cells of the same and the next column in the row below. `grid.missing?` is a list of cells that do not exist, for both kinds: they cannot be entered and are nobody's neighbours. Without it a grid has no fixed size.
- `AttributeDefinition.optional?`: true lets the value be null, "empty", for any type; `defaultValue` may then be null. Without it null is refused, except for type `json`. Comparing with `eq` works; arithmetic with null throws.
- `Project.seatAttributes?` defines attributes that every seat gets, unless the supplied seat already has a value. `Project.seatRange?` is `{minimum,maximum}`.
- `Project.scoring` is `{sourceId,score,result?,endReason}`. `score` and `result` are evaluated per seat.
- `Project.ruleConfig?` is `{maxAutomaticIterations}`, default 100.

## 3. Effects

| Kind | Fields and meaning |
| --- | --- |
| `noop` | Nothing |
| `sequence` | `nodes`, in order |
| `if` | `condition`, `then`, `else?` |
| `repeat` | `times`, `do`; the item is the zero-based pass number |
| `forEach` | `of`, `do`; `of` is evaluated once, the item is the element |
| `while` | `condition`, `do`; the condition is checked before every pass |
| `template` | `effectTemplateId`, `parameters?`; runs another template's effect |
| `moveComponent` | `componentId`, `toZoneId`, `position`, `cell` |
| `setAttribute` | `holder`, `attributeId`, `value` |
| `transferAttribute` | `fromHolder`, `fromAttributeId`, `toHolder`, `toAttributeId`, `amount` |
| `shuffle` | `zoneId`; fewer than two components is not an error |
| `setState` | `componentId`, `state`: an expression giving the ID of a state or die face, or null; setting the present state is not an error |
| `roll` | `componentId`; one of its faces, or of its states for another piece, each with the same chance, from the seeded generator |
| `prompt` | `seatId`, `prompt`, `required`, `options`, `generatedOptions?`, `then?` |
| `startModifier`, `endModifier` | `modifier`; `modifierId` |
| `componentEffect` | `componentId`: runs the effects of the templates without a trigger that the piece's definition refers to, clauses first, then icons, then keywords, each with its parameters and with that piece as source. Without such a template nothing happens. It is how a card is played, and how one card copies another |
| `endPhase` | `nextPhaseId?` |
| `endGame` | `reason` |
| `replaceEvent` | `effect`, or null to cancel |

- Fields that name a component, zone or seat are expressions. Attribute, template, phase and rule IDs are literal.
- **Position** is null, an index, `"top"`, `"bottom"` or an expression giving one of these. The top of a stack is the last component; index 0 is the bottom. Null means the end. **Cell** is an address, null or an expression.
- **Authority.** Effects are not limited by hand ownership; players' own moves are.
- **Templates** see none of the caller's items. A template must not reach itself. Running a template, from a `template` node, a core action, a standing rule or a setup step, does not look at its trigger. If it has one, that still works on its own in windows, so a shared step that should run only when called has no trigger.
- **States** of a die are the IDs of its faces; those of any other piece are its `states`. A die starts with state null and then shows no face.
- **Loops** may nest and contain prompts. Every pass counts against `maxAutomaticIterations` for the whole run.
- **`prompt`** performs the chosen option if its type is primitive, then runs `then` with `answer` set. A required prompt with no options fails. An optional one is skipped.
- **`endPhase`** ends the current phase whatever its end condition says. Its own next phase follows, or the named one, which may be an ancestor to start afresh. The rest of the effect still runs. The last request wins. It is an error without a current phase.
- **`endGame`** finalizes scoring at once and stops everything else.

### Replacing a move

`replaceEvent` is allowed only in a template with a `when` trigger on a move type, not for `phase` or `any`. No core action, cost, standing rule, setup step or other template may reach one.

- With null the move is cancelled: game data returns to the original state, no cost is paid, and `move.cancelled` is emitted.
- With an effect, `move.replaced` is emitted and the effect runs instead of the cost, the move and the action's effect. The `after` window and everything later still follow.
- Both events have the visibility the original move would have had.

## 4. Running a move

### States are immutable

A state, move or event is never changed after it was returned. A new state shares every part that did not change with the state before it, and events are shared between the returned list and `turnEvents`. Callers must not change what they receive; copy it first. This is what makes a move cheap, so engine code replaces a changed record and its array and never writes to one it did not create in the same run.

`setImmutabilityGuard(true)` enforces this: every state, event list and project that `initializeGame` and `apply` return is then frozen all the way down, so a later write throws. Tests and development builds turn it on. It is off by default, because freezing costs time and changes no result.

### Which moves are possible

- `possibleMoves(state, seat)` lists the moves of the available core actions, or the options of the seat's prompt, after checking conditions, budget and turn order. It does not try them out, so `apply` may still refuse one, for example when a later cost fails.
- `legalMoves(state, seat)` is the same list without those that `apply` refuses. It costs one `apply` per move. Interfaces use it.
- A player that needs only one move, such as a playout, picks from `possibleMoves` and picks again without that move when it is refused. This gives every legal move the same chance as picking from `legalMoves`.

### Two modes

A project without phases, core actions, standing rules, derived values and triggered templates allows free manual moves, with the step 1 event shapes. Any of these turns the rule runtime on. Then:

- with phases, a player's move must belong to an available core action
- without phases, primitive moves stay legal and core actions are offered as well

### Order

1. The move is checked: structure, actor, and whether it is legal at this moment. An illegal move is rejected before any window opens. An ended game rejects everything. A pending decision accepts only an answer.
2. The `when` window opens, its effects resolve, and it closes.
3. Unless cancelled or replaced: the cost is paid, the move itself happens, and the action's effect runs.
4. The `after` window opens, its effects resolve, and it closes. Triggers on emitted events are resolved with it.
5. The move is committed.
6. The settle run repeats until nothing changes: standing rules, expiry of modifiers, a requested phase change, end conditions. Then scores are evaluated again; if one changed, it settles once more.

Every public attempt uses exactly one move number, whether it is accepted, rejected or an answer. Every event has the next event number and is added to `turnEvents` once.

Any error, such as a failed cost or an exceeded iteration cap, rolls the game data back and emits `move.rejected`. If a settle run fails before any answer was given in it, the whole move is rejected.

### Prompts and resuming

Resolution is deterministic, so a suspended run resumes by running again from its original state with the recorded answers.

- `PendingDecision.continuation` is `{stage,originalState,move,entries,emittedCount,derivedBefore?}`; `derivedBefore` holds the derived values from before the move while a settle run waits. `stage` is `setup`, `move` or `settle`; `move` is set only for `move`; `originalState` contains no continuation.
- An entry is `{kind:"answer",move}` or `{kind:"rejected",events}`. Rejected answers are kept so that a new run gives the same numbers.
- `apply` returns only events after `emittedCount`.
- An answer must match an offered option by actor, type and payload. Otherwise it is rejected and the decision stays pending. The same happens when the option fails.
- `decision.decline` with an empty payload declines. An optional prompt then skips its effect. A required prompt rolls the whole move back in stage `move`, and is a rejected answer in the other stages.

Because the move is committed before the settle run, a player cannot take a move back after seeing what later steps reveal.

### Phase flow

- `phasePointer` is the innermost entered phase, or null without phases. Entering a phase with children goes on into its first child.
- End conditions are checked from the outermost ancestor inwards. The first true one exits that phase and everything inside it, then enters its next phase, leaving and entering shared ancestors as needed. The phase that ended is always left, so if its next phase is inside it, it is entered again.
- A null end condition means: end when the budget is used up, or at once if the phase has neither children nor actions. Otherwise only `endPhase` or an ancestor ends it.
- A requested change comes before end conditions. If it was made while a phase was being entered, that phase's children are not entered.
- The first turn phase entered is turn 1. Each later one adds 1, emits `turn.changed` and starts a new `turnEvents` list.
- Entering an `end` phase finishes the game with `scoring.endReason`.

### Starting a game

`initializeGame` checks the seat count, creates the state with seat attributes, emits `game.initialized`, runs the setup script in order, enters the root phase and settles. It may return a state with a pending decision. An error during setup throws.

### Scoring and ending a game

- Scores are evaluated per seat at the end of every settle run and when the game ends. A changed score emits `score.changed` and updates `scores`, `ranking` and `ranks`. `ranking` is by score, highest first, then seat order.
- `ranks` keeps ties: equal scores share the best rank, so a cooperative result ranks every seat 1.
- When the game ends, `results` holds `"win"`, `"loss"` or `"draw"` per seat, from `scoring.result`. Without it, a sole rank 1 wins, a shared rank 1 draws and the rest lose. This is what tells a shared win from a shared loss.
- `status` becomes `ended` and `endReason` is set.

### State fields

Optional in `GameState`, with defaults for older states: `turn` 1, `turnEvents` `[]`, `status` `"playing"`, `scores` `{}`, `ranking` `[]`, `ranks` `{}`, `results` `{}`, `endReason` null, and `phaseRequest`, absent unless a phase change is requested. `turnEvents` holds the current turn only. Older modifier records may lack `ruleSourceId`. The full event stream stays outside the state, with the session, server or replay.

## 5. Events

| Type | Payload |
| --- | --- |
| `move.applied`, `move.rejected` | `moveType`; and `reason` when rejected |
| `move.cancelled`, `move.replaced` | `moveId`, `cancelled`, `replacementEffectId` |
| `window.opened`, `window.closed` | `windowId`, `windowName`, `timing`, `moveType` |
| `effect.queued`, `effect.resolved` | `effectId`, `clauseId`, `templateId`, `optional`, `order`, `answer` |
| `decision.prompted` | `decisionId`, `seatId`, `prompt`, `required` |
| `decision.answered` | `decisionId`, `seatId`, `moveType`, `declined` |
| `action.taken` | `actionId`, `budgetExempt` |
| `phase.requested` | `phaseId`, `nextPhaseId` |
| `phase.exited`, `phase.entered` | `phaseId`, `kind`, `nextPhaseId` |
| `turn.changed` | `previous`, `turn` |
| `standingRule.checked` | `ruleId`, `matched`, `iteration` |
| `modifier.started`, `modifier.ended` | `modifierId`, `ruleId`, `sourceId` |
| `component.stateChanged` | `componentId`, `previous`, `state` |
| `component.rolled` | `componentId`, `previous`, `state`, `value`; also when the same face comes up again |
| `derived.changed` | `derivedValueId`, `value` |
| `score.changed` | `seatId`, `previous`, `value` |
| `game.ended` | `reason`, `ranking`, `ranks`, `results` |

The step 1 events (`game.initialized`, `component.moved`, `attribute.changed`, `attribute.transferred`, `zone.shuffled`) are unchanged. In `"rules"` mode, `derived.changed` entries for values whose change no rule can notice are omitted; interfaces, `legalMoves`, and replay use `"all"`.

### Which rule caused an event

- `EventCause.rule?` is `{kind,id}` with kind `coreAction`, `standingRule`, `phase`, `effectTemplate`, `setupStep`, `modifier` or `scoring`. Every event emitted while an authored rule runs names the rule that started it. A `template` node does not change it.
- `effectId` is the effect template that is running.
- For card text, `clauseId` is the clause and `componentId?` the card it is on.

### What each viewer sees

- `component.moved` is complete for a viewer who can see the source or target zone. For others, `componentId`, `position` and `cell` are null.
- `component.stateChanged` and `component.rolled` are complete for a viewer who can see the piece's zone; others do not get them.
- `zone.shuffled` keeps its order only for viewers who can see the zone.
- `game.initialized` is shown without its `seed`, from which anyone could compute the order of every deck.
- Prompt events are for the prompted seat only.
- `cause.rule` is always kept. `cause.componentId` is kept when the viewer can see the component.
- Derived value, score and modifier events are as restricted as the most hidden thing they depend on.
- Unknown event types and object-valued attribute changes are left out.

## 6. Player view

`PlayerView` has `derivedValues`, `scores`, `ranking`, `ranks`, `results`, `endReason` and `legalMoves` besides the step 1 fields.

- A derived value that depends on something the viewer cannot see is left out.
- A modifier is shown when its source and target are visible.
- Windows are shown without their queued effects.
- Only the prompted seat sees the pending decision, and never its continuation.
- `legalMoves` lists the seat's moves from available core actions, or its prompt options, each checked with `apply`.
- A prompt's options are shown in full to the asked seat, also when they name cards it could not see before. That is how a rule lets a player look at cards. The engine's own question about the order of effects never names a hidden card.
- A core action move that names a component the seat cannot see is left out, because the move would reveal it. Drawing from a hidden deck is therefore authored as a custom move whose effect moves the top card.
- While a decision is pending, `waitingFor` names the seat that must answer.
- `hiddenZones` gives the number of components in each zone the seat cannot see.

## 7. Presentation data

Project data that decides how a game is shown. It never changes the rules, the events or a player's view; the engine only validates it. All fields are optional, and older projects without them stay valid. `ui_design.md` section 2 says what each one looks like.

- `ComponentDefinition.name?`: a non-empty string.
- `ZoneDefinition.topVisible?`: true on a zone of type `stack` that not everybody may look into. The top piece is seen by everybody, as if it lay in a public zone, unless its state shows its back; the pieces under it follow the zone's own visibility. A piece put on top is told to everybody, and so is the one that then lies on top when a piece is taken away. Reading the top piece, for example with `at` of `components` and index -1, is reading something public; reading any other piece, or the whole list, is not. The number of pieces is public as always.
- `ZoneDefinition.shownInPlay?`: true (default), false, or `"whenNotEmpty"`.
- `AttributeDefinition.audience?` and `DerivedValueDefinition.audience?`: `"players"` (default) or `"helper"`.
- `DerivedValueDefinition.pins?`: a list of `{target,label,icon?,outOf?}`. `target` is `{kind:"zone",zoneId}` with a zone definition ID, or `{kind:"component",componentDefinitionId}`. `label` is a non-empty string. `outOf` is the ID of another derived value with the same `perSeat`. A per-seat value may only be pinned to a per-seat zone.
- `DerivedValueDefinition.highlight?`: boolean, or `{zoneId}` of a grid zone definition; then `{row,column}` records mean cells of that zone. The value must give an array of component IDs, of `{zoneId,cell}` records, or of lists of these; other values are not marked.
- `ScoringDefinition.showScores?` and `shared?`: booleans, default false.
- `ComponentStateDefinition.side?`: `"front"` (default) or `"back"`: which side of a card shows in that state. `look?`: `"normal"` (default), `"faded"` (pale and without colour, but readable), or `"turned"` (a quarter turn). A state with the front side hides nothing, whatever its look.
- `ZoneDefinition.otherPlaces?`: for a per-player zone that is public or has a visible top piece (`topVisible`), up to five rectangles `{x,y,width,height}` where the copies of the other players are shown, in seat order from the player who looks. Without them only the copy of the player who looks is on the table. A copy fills its place and carries its player's name: the pieces of a row, group or hand are arranged anew in it, in several lines if needed; grids, tracks and free shapes keep their arrangement and are scaled.
- `ZoneDefinition.stackEqual?`: true lays pieces with the same definition and state in a row, a group or a hand on one pile with their number. Rules do not notice it; each piece can still be chosen, the top one first.
- A region of kind `text` of a card face shows the texts of the card's clauses when the face's own `text` is empty, one below the other.
- A cell of a grid with several pieces shows the top one and their number.
- Token appearance `shape`: `pawn`, `meeple`, `custom`, `cross`, `ring`, `disc`, `square`, `cube`, `cylinder` or `crown`. Only `custom` has a `customShape`.
- `CardFace.style?`: `{background,accent,pattern}` with two colours and pattern `plain`, `lattice`, `stripes`, `dots` or `rays`.
- `CardRegionDefinition.style?`: `{size?,weight?,align?,valign?,rotate?,color?,colorBy?,fill?}`. `fill: true` fills the whole region with its colour; text and symbols on it are black or white, whichever reads better, and a region whose value is empty is still filled. Regions are drawn in their order, so a filled one can lie under others. `size` is a positive number of millimetres, `weight` `regular` or `bold`, `align` `left`, `center` or `right`, `valign` `top`, `middle` or `bottom`, `rotate` 0 or 180, `color` is the region's own colour; `colorBy` and a value's own colour win over it. `colorBy` is an attribute ID that some component definition or card face has; the same holds for the keys of `valueStyles`.
- `CardFaceLayoutDefinition.valueStyles?`: `{[attributeId]: {[value]: {text?,symbol?,color?}}}`. `symbol` is a built-in name listed in `ui_design.md`, or `asset:<id>` of a picture of the project.
- A region of kind `field` shows the face's `fields` entry of its attribute, else the component's own attribute.
- `reference?` on core actions, standing rules, phases, derived values and effect templates: where the rule stands in its source, such as "5.1". Names stay free of such numbers.
- `{valueId}` in a prompt's text stands for that derived value, which must not be per seat. Events keep the placeholder; the interface fills it in from the player's view.
- `Project.assets?`: a list of `{id,name,data,oneColour?}`, `data` being an image as a data URL. `oneColour: true`: used as a symbol, the picture's shape takes the colour a built-in symbol would have. An `icon` of a pin and `IconDefinition.picture?` take `asset:<id>` as well; without `picture` an icon is drawn as the built-in symbol of its name, else as its name. An image field (`board` image, `CardFace.image`) is `asset:<id>` of an existing one or a data URL of PNG, JPEG, WebP or SVG. Other URLs and file names remain in the project as text but are not loaded and show a missing picture. The editor gives the engine the project without its assets, because no rule reads them; exports hold them.
- `Project.sheets?`: score sheets on the table, a list of `{id,name,shape,rows,shownInPlay?}` with a rectangle `shape`. A sheet has one column per player. A row is `{id,kind,label,valueId?,attributeId?,previewId?,actionId?}` with kind `heading`, `line` or `total`.
  - A line or total shows, per player, a per-seat derived value (`valueId`) or a seat attribute (`attributeId`), never both; empty when it is null or the viewer may not see it. A heading shows its label only.
  - `previewId` is a per-seat derived value shown pale while the cell is empty; null shows nothing.
  - `actionId` is a core action. While the player who looks has exactly one offered move of it, a click on their cell in that row plays it.
- `ZoneDefinition.sides?`: `{top?,bottom?,left?,right?}`, a colour for each side of a grid with a set size. It is drawn along the outer edge of the first or last row or column.
- `ZoneDefinition.cellNames?`: `{rows,columns,fromBottom?}` with `rows` and `columns` `"numbers"` or `"letters"`, not both the same. The names stand along the left and the bottom edge, and a cell is called by them, column first ("D4"); without them it is "row 4, column 4". `fromBottom` counts the rows from the bottom.
- A colour is `#rrggbb` or a CSS colour name.
