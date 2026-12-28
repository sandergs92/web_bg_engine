# Build plan — Parts A to E

The user lifted the stop after step 3 on 26 December. Read `rule_contract.md` before every engine task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

Steps 1 to 3 are done, except the rule editors 3.11a to 3.11c, which Part E replaces. Their commits are in `history.md`.

## Part A: finish step 3 — done

- A1a, A1b `a335fcf`; A2a, A2b1 `e95344c`; A2b2 to A2b4 `cdf73aa`; A2b5 `1f24075`; A1c, A1d (see `history.md`)

## Part B: rebuild the interface — current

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
- B15 Table surface, in four runs: a the stage on Play's drawing, geometry and snapping: done, reviewed with b; b handles, moving, keys: done; c drawing zones and free shapes: done, reviewed with d; d placing pieces
- B16 Pieces surface, in three runs: a columns and grid; b column menu; c copy and paste
- B17 Card faces surface, in four runs: a the face and its regions with handles; b inspectors; c "Show values as" and paper; d free shapes of tokens drawn by points
- B18 pictures: `Project.assets`, import, use, export
- B19 templates and the New project dialog; Layout select in the top bar
- B20 proofs: build the tic-tac-toe table from an empty one; build the Regicide table (54 cards pasted into the sheet, card face with symbols and colours per suit, all zones, a face-down state) without Advanced or the debug drawer, drawn the same as the sample's with all cards in one zone; every gap is solved generally and reported; strip and rebuild the samples' presentation; no-ids in Design; no sample names in the source; helper zones of the Regicide sample moved so that they do not lie under others in Design; screenshots of both templates in Play; old Design code removed

Before Part C:

- S1 values that only the interface shows cost a playout nothing, with exact replay; benchmark again

## Later parts

- Part C: The King is Dead, second edition, as project JSON. At its end: a report of every change to `apps/editor/src` it needed, and every presentation need the data could not express, each solved generally.
- Part D: second paper test, then update `design_doc.md` (orchestrator only).
- Part E: the rule editors from `authoring_design.md`, as surfaces of `ui_design.md` section 6, with the presentation fields listed there for Part E and the rebuild test extended to them. **Stop for the user** once tic-tac-toe is authored in the editor.
- Step 6 of the design document (bots), later: once a game has bot seats, the view stays on the human seat by default.
