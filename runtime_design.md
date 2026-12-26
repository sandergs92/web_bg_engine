# Rule runtime design (tasks 3.3 to 3.9)

How `packages/engine/src` implements `rule_contract.md`. The contract says what happens; this file says where the code lives. Follow these names so tasks fit together.

## Idea

`apply` stays pure from the outside. Inside, one mutable `Run` object holds a working copy of the state. Effects are ordinary recursive functions that change the run. A prompt without an answer throws `Suspended`. Resuming runs everything again from the original state with one more recorded answer.

## Modules

| File | Contents |
| --- | --- |
| `runtime.ts` | `Run`, `emit`, `performMove`, `countIteration`, `Suspended`, `GameOver` |
| `prompts.ts` | `askPrompt`, answer matching, continuation building |
| `effects.ts` | `runEffect(run, node, scope)` for every `EffectNode` |
| `windows.ts` | `openWindow(run, timing, trigger)`: collect, order, ask, resolve |
| `core-actions.ts` | matching a move to an action, conditions, cost, budget, `hasLegalMove` |
| `generated-moves.ts` | `CoreActionMove` and `GeneratedMoves` to `Move[]` |
| `modifiers.ts` | start, end, expiry, `modifiedValue` |
| `standing-rules.ts` | `checkStandingRules(run)` |
| `phases.ts` | `enterPhase`, `settle(run)`, turn changes |
| `scoring.ts` | scores, ranking, tied ranks, results, `finishGame` |
| `transaction.ts` | `runMove`, `runSettle`, `runSetup`, rollback, resume; used by `apply` and `initializeGame` |

Import direction is top to bottom of what each needs; no cycles, with one exception: `derived.ts` calls `core-actions.ts` for `hasLegalMove`. Because `core-actions.ts` runs effects, longer cycles pass through that one call; it happens only inside a function, never while modules load. `effects.ts` never imports `windows.ts`, `phases.ts` or `transaction.ts`.

## Core types

```ts
interface Run {
  stage: "setup" | "move" | "settle";
  state: GameState;              // working copy owned by the run
  events: GameEvent[];           // everything emitted by this run
  move: Move | null;             // the player's move in stage "move"
  entries: ContinuationEntry[];  // recorded answers and rejections
  cursor: number;                // next entry to consume
  iterations: number;            // loop passes and automatic steps so far
  answer: JsonValue;             // payload of the latest answer, null at first
}

interface EffectScope {          // what expressions inside an effect can see
  item?: ExpressionItem;
  outerItems?: readonly ExpressionItem[];
  sourceComponentId: EntityId | null;
  event: GameEvent | null;       // the trigger event; its actor is eventActor
  parameters: Record<string, JsonValue>;
  cause: EventCause;             // cause for emitted events
}
```

## Rules for every module

- Only `emit` appends events. It assigns `sequence`, advances `nextEventSequence`, and appends to both `run.events` and `state.turnEvents`.
- State changes happen next to the `emit` that records them.
- `performMove` calls the existing primitive resolvers, then re-emits their events with the scope's cause. It keeps `nextMoveSequence` unchanged; `transaction.ts` advances it once per public attempt.
- Every `cause` passed to `emit` names the authored rule in `cause.rule` when one is running. Pass it through `EffectScope.cause`.
- Errors are thrown. Only `transaction.ts` catches them and turns them into `move.rejected`.
- `Suspended` and `GameOver` must never be swallowed by other catch blocks.

## A move from start to end

1. `apply` validates structure and actor. An ended game rejects. A pending decision only accepts an answer.
2. `runMove`: `when` window, then cost, primitive move, action effect, then `after` window.
3. Commit. `runSettle` starts from the committed state: standing rules to a fixed point, modifier expiry, a requested phase change (`endPhase`), then end conditions, repeated until nothing changes. Scores are evaluated last.
4. If a run suspends, its state gets `pendingDecision` with a continuation, and `apply` returns the events so far.
5. If a run throws, a move rolls back to its original state. A settle run that throws rejects the whole move as well, because no answer has been given yet; after an answer was given it rejects only that answer.

## Details fixed for all tasks

- **Templates see no caller items.** A `template` node runs with an empty item stack; values are passed as parameters.
- **Which components trigger:** a template with a component source triggers once per component whose definition refers to it through a mapped clause, an icon or a keyword ID equal to the template ID. Components in a zone that is hidden from all do not trigger. A template's own `parameters` are defaults; clause and icon parameters override them.
- **Controller of an optional effect:** the source component's owner, else the event actor, else the first active seat, else the first seat.
- **Ordering ties:** the first active seat chooses, else the event actor, else the first seat.
- **What opens windows:** a player's move and entering a phase. Changes made by effects do not open `when` windows, but a template may use one of the emitted event types listed in `rule_contract.md` as an `after` trigger; it is checked for every such event emitted in the run. `eventPayload` then reads that event's payload.
- **Turn number:** the first turn phase entered keeps turn 1. Each later one adds 1, emits `turn.changed` and starts a new `turnEvents` list.
- **Drawing the line on failure:** an unknown reference, a failed cost or an exceeded cap throws, and the transaction layer rolls back.
- **Who may write to what:** a `Run` owns its state object (it may assign its fields) and that state's `turnEvents` array (it may push). Everything else in a state may be shared with earlier states: to change a component, zone, seat, attribute, modifier or window, build a new object and a new array around it and assign that to the run's state. Resolvers return `{...state, changedArray}` and never copy what they did not change.
