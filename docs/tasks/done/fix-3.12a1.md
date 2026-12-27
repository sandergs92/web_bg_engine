Follow-up on task 3.12a1 in /home/sanderg/Projects/web_bg_engine. Same rules as before: no commit, no compacting, do not touch files you did not create outside this work, no .md files.

1. Grid size. ZoneDefinition gets optional `grid?: {rows: number; columns: number}` (positive safe integers, only for zones of type grid with a rectangular shape; validate in initializeGame).
   - Engine: a component.move into such a zone, and a starting placement, with a cell outside 0..rows-1 / 0..columns-1 is refused with an error whose text contains "cell" (so it falls in the "placement" reason). Without `grid` nothing changes.
   - tableGeometry.ts: one function for the cell size, used by arrange, cellFrame and gridCellAt: with `grid` it is the zone's width / columns and height / rows; without it, as now (members, or snapSizeForZone when empty). In a cell of a zone with `grid`, center the component. gridCellAt gives null outside the declared rows and columns.
   - TableCanvas draws the cell lines of a zone with `grid`.
   - tic-tac-toe.json: `board` gets grid 3 x 3.
   - Tests: engine refusal and starting placement; an empty and an occupied grid with a declared size give the same cells although footprints differ.
2. Labels written by the rule author. CoreActionMove and Move get optional `label?: string`. generateMoves copies it to the generated moves; matching an answer or an action ignores it; the validator accepts only a nonempty string. The engine's own options get labels too: effect.accept "Use this effect", effect.choose = the template's name.
   - moveLabel: when move.label exists, use it and replace every {field} by the readable value of that payload field; unknown fields stay as written. Without a label: the core action's name; for component.move "<component> to <zone>"; otherwise the last part of the move type as words. Never show null, true/false or raw IDs.
   - regicide.json labels: play "Play {componentId}"; joining a card "Add {componentId}"; attack.done "Attack with these cards"; seat.choose "{seatId} takes the next turn"; paying "Discard {componentId}"; jester.flip "Flip a Jester"; turn.yield "Yield". tic-tac-toe.json: place "Place a mark".
   - Tests for all of these labels through offeredMoves on real states, and for the fallbacks.
3. moveFor returns undefined when several offered moves fit equally well (same component, zone and cell, but different payload), and buttonMoves includes those moves, so that the player can still choose. Test it.

`npm test`, `npm run typecheck` and `npm run lint` must pass from the root. Report changed files and test counts.
