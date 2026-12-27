Task B6a: `src/play/choices.ts`: what a seat can do now, sorted into things to click and buttons. Pure functions, no React. First read docs/tasks/common.md.

Read ui_design.md sections 4 ("Interaction states" and the click rules) and 5 (points 4 and 5, "Prompts about pieces"), src/playMoves.ts (moveLabel, offeredMoves, componentName …), src/table/layout.ts and scene.ts, and rule_contract.md section 2 "Moves and generated moves" and section 6.

The seat's options are `offeredMoves(state, seat)`: core action moves, or the options of its prompt.

```ts
interface Choices {
  /** One click on this piece answers: the move for it. */
  pieceMoves: ReadonlyMap<EntityId, Move>;
  /** Pieces to pick up first, each with where it may go. */
  sources: ReadonlyMap<EntityId, { zoneId: EntityId; cell: CellAddress | null; move: Move }[]>;
  /** Zones and cells that answer by themselves, without picking a piece up. */
  targetMoves: readonly { zoneId: EntityId; cell: CellAddress | null; move: Move }[];
  /** Everything else, in the offered order. `offTable`: a piece that is not on the screen. */
  buttons: readonly { move: Move; label: string; offTable: EntityId | null }[];
  decline: Move | null;            // when the prompt is optional, or a required one can be taken back
}
function readChoices(state: GameState, seat: SeatId, shown: { pieces: ReadonlySet<EntityId>; zones: ReadonlySet<EntityId> }): Choices;
```
Rules, all by the shape of the payload and never by move type names or games:
- A `component.move` option names a piece (`componentId`) and a place (`toZoneId`, `cell`).
  - While a prompt is pending: when every such option of one piece goes to a single place, the piece itself answers with one click (`pieceMoves`). The place needs no click, because a prompt asks for the piece.
  - Without a prompt: a piece in a tray zone (type "hand") with exactly one place also goes into `pieceMoves`; and in every case the piece is in `sources` with its places, so that it can be dragged or placed by hand.
  - When all options without a prompt that lead to one cell or zone use pieces that look the same (same definition, owner and state), the place alone answers (`targetMoves`), for example an empty cell in tic-tac-toe. Of equal pieces, the first one is used.
- Any other option whose payload has exactly one string field that is the ID of a shown piece, and no other option with the same piece: `pieceMoves`. The same with a zone ID (also `{zoneId, cell}`): `targetMoves`. A payload that names a seat: a button.
- Identical pieces: when an option names one of several pieces that look the same in the same zone (same definition, owner, state), all of them answer with that option, unless another option names that very piece.
- Two different moves for the same piece or place (after these rules) make it ambiguous: then both are buttons.
- What is not on the screen (`shown`) is a button with `offTable` set to the piece, if the payload names one.
- `decline`: the same move as today's `declineMove`. Keep its meaning: "Skip" for an optional prompt, "Take back" for a required one that can be taken back (view.pendingDecision.canDecline).

Also export:
- `instruction(state, seat, choices): string`: the text for the action bar: the prompt's own text; or, without a prompt, "Your turn. Play a card or choose an action." style sentences built from what exists: pieces only: "Choose a piece to play."; places only: "Choose a place."; buttons only: "Choose an action."; pieces and buttons: "Choose a piece, or an action below."; nothing: "Nothing to do.". For a seat that is not to act: "Waiting for <name>." and for an ended game "".
- `legalTargetsFor(choices, selected: EntityId | null)`: the places to highlight: those of the selected source, else `targetMoves`.

Tests: test/choices.test.ts: tic-tac-toe (cells answer, no buttons, supply pieces are sources), Regicide first play (hand cards one click; Yield is a button), the join prompt (cards one click, the "done" option a button), damage prompt, choosing a seat after a Jester (buttons), solo flip; small hand-made projects for: a zone choice, a cell choice, identical pieces, ambiguity, an off-table piece, optional and required prompts; and for every position of the pinned win2 game (packages/engine/test/fixtures/regicide-games.json): every offered move is reachable exactly once through pieceMoves, targetMoves or buttons, or through sources.

Prompt texts go through `promptText` in src/playMoves.ts (it fills in named values).
