Task 3.12a1: legal moves for Play, as pure functions, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 6; design_doc.md "User interface" (Play mode); apps/editor/src/manualMoves.ts, tableGeometry.ts, zoneGeometry.ts (snapSizeForZone); packages/engine/src/view.ts, types.ts (PlayerView); apps/editor/src/samples/*.json; tests of those files.

CHANGE ONLY: packages/engine/src/view.ts, types.ts, index.ts (small additions below) and one engine test; apps/editor/src/playMoves.ts (new), tableGeometry.ts, apps/editor/test/playMoves.test.ts (new), test/tableGeometry.test.ts (additions).

BUILD
1. Engine: the view's pendingDecision gets `canDecline: boolean`: true for an optional prompt, and for a required one while the player can still take the move back (continuation stage "move"). Also `activeSeats: SeatId[]` in PlayerView (from core-actions.ts activeSeats; [] when the game has ended). Export usesRuleRuntime from index.ts.
2. playMoves.ts, no React:
   - `offeredMoves(state, player): Move[]`: with the rule runtime viewFor(state, player).legalMoves; otherwise manualLegalMoves(state, player).
   - `seatToAct(state, current): SeatId`: the prompted seat; else `current` if it is active; else the first active seat; else current.
   - `componentMoves(moves, componentId)`, `targetZones(moves, componentId): EntityId[]`, `targetCells(moves, componentId, zoneId): CellAddress[]`, and `moveFor(moves, componentId, zoneId, cell): Move | undefined` for component.move moves. In a grid the cell must match exactly; when no cell is given and only one target cell exists, take that one.
   - `buttonMoves(moves): Move[]`: moves that are not a component.move.
   - `moveLabel(state, move): string` readable for a player: the name of the core action it belongs to (move IDs start with the action ID followed by ":") and the readable values of its payload; component IDs become component names, seat IDs display names, zone IDs zone names. A component name is the card's front title, else the definition ID. `decision.decline` is "Skip" for an optional prompt and "Take back" otherwise. No raw JSON.
   - `declineMove(player)`: {id:"decline", type:"decision.decline", actor, payload:{}}.
3. tableGeometry.ts: `gridCellAt(state, zoneId, viewport, point): CellAddress | null` and `cellFrame(state, zoneId, cell, viewport): Frame`. Cells use the same size that arranging uses; for an empty grid use snapSizeForZone, so that cells exist before the first piece is placed. Points outside the zone or left/above it give null.

ACCEPTANCE tests with the default project, tic-tac-toe and regicide.json: offered moves for both kinds of project; cells of the empty tic-tac-toe board and moveFor on each; seatToAct for active seats and a prompted other seat; labels for playing a card, for "attack.done", for choosing a seat, and declining; canDecline in both stages; no moves for a seat that may not act.
