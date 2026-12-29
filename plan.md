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

- S1 done: `apply(..., { values: "rules" })`, 7,960 to 8,745 steps/s for 2-seat Regicide; reviewed with Y2a

## Part Y: Yacht dice, between S1 and Part C — no stop

- Y1 done: `example_rulebooks/yacht_rules.md`, `yacht_mapping.md`
- Y2 engine (`docs/tasks/y2.md`): a states and dice; b values that may be empty; c choosing several pieces
- Y3 interface (`docs/tasks/y3.md`): a dice and choices in Play; b score sheets drawn; c clicked in Play; d edited in Design; e proofs
- Y4 the table built in Design by a browser test, the rules by hand, the sample
- Y5 tests per rule section, whole games for 1, 2 and 4 players, a game by clicking, bench
- Y6 report: every addition to the contract, every change to `apps/editor/src`, every presentation need the data could not express

## Later parts

- Part C: The King is Dead, second edition, as project JSON. At its end: a report of every change to `apps/editor/src` it needed, and every presentation need the data could not express, each solved generally. The user confirmed the 13 borders.
- Part D: second paper test, for The King is Dead and Yacht dice, then update `design_doc.md` (orchestrator only).
- Part E: the rule editors from `authoring_design.md`, as surfaces of `ui_design.md` section 6, with the presentation fields listed there for Part E and the rebuild test extended to them. **Stop for the user** once tic-tac-toe is authored in the editor. After the reply: Yacht dice, then Regicide, then The King is Dead, each move for move the same as its sample.
- Step 6 of the design document (bots), later: once a game has bot seats, the view stays on the human seat by default. The generator is re-seeded for each iteration, so that a playout does not know future rolls.
