Task 3.13a: tic-tac-toe as project JSON, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: a sample JSON file may be as long as it needs; keep the test file under about 350 lines. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md (all); packages/engine/src/types.ts (Project and everything under it); apps/editor/src/project.ts (how a project looks); context.md "User requirements that still apply".

CREATE ONLY
- apps/editor/src/samples/tic-tac-toe.json: a complete Project as plain JSON. Written by hand or by a throwaway script outside the repository; the JSON is the source.
- packages/engine/test/tic-tac-toe.test.ts: loads that JSON with readFileSync and plays it through the public API (initializeGame, legalMoves, apply, viewFor, replayGame).
No game logic in TypeScript. If something cannot be expressed or the engine misbehaves, stop and report exactly what; do not work around it.

THE GAME
- seatRange 2 to 2. rulebook: a few sentences of Markdown, one source `ttt-rules` of kind rulebook.
- Component definitions `mark-x` and `mark-o`, tokens of 40 x 40 mm with an appearance (different colours). Table 400 x 300 mm.
- Zones: `board`, a public 3x3 grid of 120 x 120 mm; `supply`, a public pool per seat.
- Layout: five `mark-x` instances owned by "s1" and five `mark-o` owned by "s2", all starting in `supply`.
- Derived values: `lines` (the 8 lines as a literal array of arrays of {row,column}); `winningLines` (lines whose three cells each hold one component, all with the same owner); `winner` (that owner, or null); `boardFull`.
- Core action `place`: generatedMoves of = the nine literal cells filtered to empty ones; move `component.move` with componentId = the first component of the acting seat's supply, toZoneId "board", position null, cell = item. cost null, no effect.
- Phases: root phase `match` with two children: round `game` and then `end` of kind end. `game`: endCondition = there is a winner or the board is full, next phase `end`; its child turn `turn`: active = the seat at (turn - 1) mod number of seats, legalMoveIds [place], actionBudget 1, endCondition null, next phase `turn`. `match`: endCondition null, next phase `end`.
- Scoring: score 1 for the winner, otherwise 0; result win, loss, or draw when there is no winner; endReason "Game over".

ACCEPTANCE tests: seats alternate; an occupied cell and the wrong seat are refused and change nothing; s1 wins with a row, a column and a diagonal, s2 wins once, each ending at once with ranking winner first, ranks 1 and 2, and results; a full board without a line is a draw with both ranks 1; legalMoves has 9, then 8 moves for the active seat and none for the other; viewFor shows the derived `winner`; replayGame gives the same state and events for a won and a drawn game; 20 random games by seed all end; after the end no move is accepted.
