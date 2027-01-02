# Build plan — Parts A to E

The user lifted the stop after step 3 on 26 December. Read `rule_contract.md` before every engine task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

Steps 1 to 3 are done, except the rule editors 3.11a to 3.11c, which Part E replaces. Their commits are in `history.md`.

## Part A: finish step 3 — done

- A1a, A1b `a335fcf`; A2a, A2b1 `e95344c`; A2b2 to A2b4 `cdf73aa`; A2b5 `1f24075`; A1c, A1d (see `history.md`)

## Part B: rebuild the interface — done

Read `ui_design.md` before every task here. Presentation data: `rule_contract.md` section 7.

- B1, B2 presentation data; Mantine, theme, tokens, palette: `c47d4bb`
- B4 table layout, camera, scene: done
- B5, B9 drawing of all pieces and zones; presentation data of both samples: done
- B6 choices, stage, movement: done
- B3, B7, B8a workspace state, shell, Play screen: done
- B8b, B8c side panel and log: done
- B10 screenshots script, no-IDs test, old Play code removed: done

The user accepted Play and its decisions (28 December) and gave the requirements for Design mode, now in `ui_design.md` section 6. No extra stop after Design mode.

Design mode (task texts in `docs/tasks/`):

- B11 done: `src/design/edit.ts`, `src/design/edits/`, `src/autosave.ts`
- B12 done: `src/table/draw/defaults.ts`, free play with piles, Inter bundled
- B13 done: `src/design/DesignScreen.tsx`, `surfaces.tsx`, `selection.ts`, `context.ts`, `tree/`
- B14 done: `src/design/fields/`, `inspectors/`, `icons.ts`, `PiecePicture.tsx`
- B15 done: `src/design/table/` (stage, gestures, drawing, placing), `src/design/canvas/Overlay.tsx` (handles, for card faces too)
- B16 done: `src/design/sheet/` (columns, grid, column menu, copy and paste)
- B17 done: `src/design/cardFace/`, inspectors for card faces and regions, token shapes drawn by points
- B18 done: `src/assets.ts`, `AssetProvider.tsx`, `design/fields/PictureField.tsx`; the engine never gets the pictures
- B19 done: `src/templates/`, `shell/NewProjectDialog.tsx`, Layout select, better automatic cards
- B20 proofs:
  - a done: `test-browser/design-acceptance*.spec.ts`, both tables built by hand and equal to the samples pixel by pixel. Gaps found and solved: exact text sizes; value styles for values that only other cards have; text size of symbol regions
  - b done: `test-browser/design-rebuild.spec.ts`, no gaps
  - c done: no IDs in Design, `test/no-sample-names.test.ts`, 7,400 lines of old Design code removed, screenshots in `docs/ui/after`

Before Part C:

- S1 done: `apply(..., { values: "rules" })`, 7,960 to 8,745 steps/s for 2-seat Regicide

## Part Y: Yacht dice, between S1 and Part C — no stop

- Y1 done: `example_rulebooks/yacht_rules.md`, `yacht_mapping.md`
- Y2 done: states and dice (`states.ts`), values that may be empty, choosing several pieces (`selections.ts`)
- Y3 done: dice and choices in Play (`play/useSelections.ts`, `stage/useDiceMotion.ts`), score sheets (`table/sheets.ts`, `draw/sheet.ts`, `play/sheetChoices.ts`), edited in Design (`design/edits/sheets.ts`, `SheetInspector.tsx`)
- Y4 done: rules, the table built in Design (`npm run sample:yacht`)
- Y5 done: whole games, clicking, bench, screenshots
- Y6 done: named values once per state (7,700 steps/s); report in `docs/reports/yacht-dice.md`

## Part H: Hex, after Yacht dice and before Part C — no stop

- H1 done, paper test (orchestrator): `example_rulebooks/hex_rules.md`, `hex_mapping.md`; source `HexCrossBoard.pdf`, page 2, boards of pages 1 and 2. Only Hex for two players with the swap rule. The mapping says whether the additions also express Y (page 3) and Pentalath (page 4); if not, they are too narrow. Then a short note to the user with what is missing, and on without waiting
- H2 engine: a done (`cells.ts`: cells, neighbours, six-sided grids); b done: connected groups (`groups.ts`)
- H3: a done: six-sided boards on the table (`table/hex.ts`, `table/square.ts`, `cellNames.ts`), ranked bar at the end of a game; b done: cells edited in Design (`edits/cells.ts`, `gridRules.ts`, `CellFields.tsx`), layouts without some zones (`edits/layoutZones.ts`)
- H6 done (moved forward): boards with many cells play fast (`component-index.ts`, `expression-cache.ts`)
- H4: a done: rules (`samples/hex-rules.json`); b done: the 7x7 and 11x11 tables built in Design by a browser test and merged into `samples/hex.json`
- H5 done and reviewed: pinned whole games with exact replay in both modes, 10 playouts per board in the suite and 200 per board for the report, clicking with swap/undo/reload, screenshots, and `docs/reports/hex.md`

## Part T: Dice town, after Hex and before Part C — no stop

- T1 done, paper test (orchestrator): `example_rulebooks/town_rules.md`, `town_mapping.md`; base game, 2 to 4 players, 19 cards; card list checked by the user
- T2 done: `zoneSeat`, order of triggered effects (an expression, `equalOrder`), `distinct`
- T3 done: zones of the other players (`edits/otherPlaces.ts`), equal pieces on one pile, looks of a state, card text from clauses, number on a cell; face-down pieces keep opaque keys (`table/pieceKeys.ts`)
- T4 done: the cards through the text path (`samples/town-rules.json`), the table built in Design (`npm run sample:town`)
- T5 done: whole games, clicking, bench, report

## Part C: The King is Dead, second edition — no stop (`docs/tasks/c.md`)

- C1 done: a visible top piece of a pile (`topVisible`), the effect of a card run by another effect (`componentEffect`)
- Done, asked by the user on 1 January: pictures of the project as symbols (`design/fields/SymbolChooser.tsx`, `table/draw/symbols.ts`)
- C2 done (`3e5795a`): open piles on the table and in Design with "Look through", regions of a map (`table/regions.ts`)
- C3a rules as JSON, base game (`docs/tasks/c3a.md`): C3a1 the frame (now), C3a2 the eight action cards
- C3b the advanced game with 12 cunning cards
- C4 the table built in Design by a browser test, own simple map, sample
- C5 whole games to a coronation and an invasion, clicking, bench, report

## Later parts

- Part C: The King is Dead, second edition, as project JSON. At its end: a report of every change to `apps/editor/src` it needed, and every presentation need the data could not express, each solved generally. The user confirmed the 13 borders.
- Paper test of "Sealed letters" (`example_rulebooks/letters_rules.md`, `letters_mapping.md`): done and kept. The game is not built; Dice town takes its place. Its list of what is missing stays useful for step 5.
- Part D: second paper test, for Yacht dice, Hex, Dice town and The King is Dead; then `design_doc.md` and `authoring_design.md` (orchestrator only). The user's instructions: `docs/tasks/part-d.md`.
- Part E: the rule editors from `authoring_design.md`, as surfaces of `ui_design.md` section 6, with the presentation fields listed there for Part E and the rebuild test extended to them. **Stop for the user** once tic-tac-toe is authored in the editor. After the reply: Hex, Yacht dice, Dice town, Regicide, The King is Dead, each move for move the same as its sample.
  - Four additions so that a designer finds out why a rule misbehaves, all in `ui_design.md` before Part E starts. Before the stop: "Why can't I?" (a refused piece or action names what stopped it, from a general engine call that never reveals what the viewer may not see; reviewed like every change to player views) and test games after every edit (random games in the background: how many did not end, how each ended, what was never used, loop limits; each finding links to its thing and opens such a game). After the stop: "This is wrong" (saves deal and moves as a scenario with what should have happened; runs again after every edit) and replay after a fix (the first point where a saved game goes differently, in plain words).
- After Part E, first the bots (step 6 of the design document): the view stays on the human seat by default; a bot thinks for a set time with the number of iterations as an upper limit; it runs playouts in several workers at once and adds up their results, measured as 1,000 iterations for every game; playouts stop early only with a score before the end or an evaluation by the designer (`context.md`, "shortened playouts" and "cheaper steps on large boards"); the generator is re-seeded for each iteration, so that a playout does not know future rolls; a bot knows what was shown to it (`letters_mapping.md`, point 3).
- Then the card text parser (step 5): from the card texts of Dice town it must produce the same clauses that are mapped by hand in Part T.
- At the end of every part: `progress.md` and `context.md` up to date before the next one starts.
