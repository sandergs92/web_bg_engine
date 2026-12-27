Task 3.12a2: clicking moves and answering prompts in Play, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: design_doc.md "User interface"; apps/editor/src/PlayMode.tsx, TableCanvas.tsx, playMoves.ts, tableGeometry.ts; apps/editor/test/PlayMode.test.tsx, TableCanvas.test.tsx.

CHANGE ONLY: apps/editor/src/PlayMode.tsx, TableCanvas.tsx, styles.css, their tests, and small pure helpers in playMoves.ts.

BUILD
- PlayMode uses offeredMoves for everything. Clicking a component selects it when it has moves; legal zones are highlighted, in a grid the legal cells (cellFrame) instead of the whole zone. Clicking or dropping on a legal zone or cell plays moveFor(...). If the selected component has exactly one move and is clicked again, play it. TableCanvas passes the point's cell for grid zones (new optional argument on onSelectZone and onComponentMove) and takes `legalCells` to draw.
- Clicking a zone or cell without a selected component plays the move when exactly one offered component.move leads there (this makes tic-tac-toe one click per mark).
- A "Your move" panel in the sidebar shows buttons for buttonMoves with moveLabel, and, while a prompt is pending for this seat, the prompt text and one button per option plus Skip or Take back when canDecline. Options that are component.move also work on the canvas.
- When another seat has to act, the panel says "Waiting for <display name>". A checkbox "Follow the active seat", on by default, switches the selected seat to seatToAct after every move and on start.
- A refused move shows its reason next to the panel (role alert). Moves chosen from the panel or canvas never need JSON.
- Free manual play in projects without rules keeps working exactly as now.

OUT OF SCOPE: derived values, results, log sentences, seat count, drawing changes other than legal cells.

ACCEPTANCE: component tests in the existing style (server rendering and pure functions) for the panel in each situation, following seats, single-move clicks, cell clicks; the existing Playwright tests still pass: run `npm run test:browser` and report it.

NOTES
- Zones of type grid may declare `grid {rows, columns}`; TableCanvas already draws their cell lines, and cellFrame, gridCellAt, moveFor, targetCells, moveLabel, seatToAct and declineMove exist in tableGeometry.ts and playMoves.ts. Use them.
- A pending prompt's options that are component.move are in offeredMoves as well.
- The move applied to the session is the offered Move object itself.
- Session moves may now include answers; playSession.ts and Undo already replay them. Check that Undo during a prompt works.
