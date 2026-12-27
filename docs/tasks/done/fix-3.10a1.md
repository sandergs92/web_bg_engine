The reviewer blocked 3.10a1: hidden information can slip past the read tracking. Fix it as follows, in /home/sanderg/Projects/web_bg_engine. Same rules as before (no commit, no compacting, do not touch files you did not create outside this work).

1. One tracker object instead of the loose callback.
   - In a small new module `packages/engine/src/read-tracker.ts`:
     ```ts
     export interface ReadTracker { zone(zoneId: EntityId): void; event(event: GameEvent): void }
     export class CollectedReads implements ReadTracker { zones: Set<EntityId>; events: GameEvent[]; ... }
     export function readsVisibleTo(state, reads: CollectedReads, player: SeatId): boolean;   // every zone visible to the player; every event public, or owner-only with the player as a viewer
     export function readsPublic(state, reads: CollectedReads): boolean;                       // every zone public, every event public
     ```
     Reuse the existing visibility helper from view.ts (move it here if that avoids an import cycle).
   - Replace `onZoneRead` everywhere (ExpressionContext, Run, core-actions, effects, scoring, view) by an optional `reads?: ReadTracker`, always passed on.
2. hasLegalMove probes. Before a move is probed with a tracker, look through its payload (deeply): every string that is a component ID reports that component's zone, every string that is a concrete zone ID reports that zone. In effects.ts resolveAttribute, report the component's zone for a component holder. In modifiers.ts contextFor, pass `reads` on.
3. Modifiers. ModifierInstance gains optional `readZoneIds?: EntityId[]`: the zones read while its source, scope, value and source zone were evaluated at the start, plus the zone of the source component (sorted by first read, no duplicates). modifierValue gets an optional `reads` argument; when a modifier is selected, it reports these zones; if an older record has no readZoneIds it reports the current zone of its source component, if that exists. Pass `reads` from derived.ts, core-actions.ts (action and budget) and wherever else modifierValue is called.
4. Events. The `eventPayload` expression reports context.event through reads.event when that event's visibility is not "public". Counting events, their type and `eventActor` are not reported.
5. Ranking. While a game is running, viewFor gives ranking [] and ranks {} to a player who cannot see everything that the scores read (evaluate scoring.score for every seat with a tracker). After the game has ended ranking, ranks and results are always shown.

Tests (extend view-derived.test.ts): hasLegalMove over a literal move that names a card in another hand; over a cost effect with a literal component holder in a hidden zone; a modifier whose value came from a hidden card changes a derived value: hidden from the other seat, and a score based on it is not public; eventCount with a condition reading the payload of a hidden event: hidden, without a condition: visible; ranking hidden during play and shown at the end.

`npm test`, `npm run typecheck` and `npm run lint` must pass from the root. Report changed files and test counts.
