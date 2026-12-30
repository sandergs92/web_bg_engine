# Yacht dice: what it took

Rules by hand as project JSON (`apps/editor/src/samples/yacht-rules.json`), the table built in Design by a browser test, both merged into `samples/yacht.json` by `npm run sample:yacht`. No code in the engine or the editor knows the game.

## Additions to the rule contract

Each also serves another game or mechanic, named in `example_rulebooks/yacht_mapping.md`.

| Addition | What for |
| --- | --- |
| Effects `setState` and `roll`, events for both | Change or roll the state of a piece; dice of any kind, turning cards |
| Expression `shownValue` | The number a die shows, or a value of the visible side |
| Optional attributes | An empty box is not a box with 0 |
| `select` on moves and prompt options | Choose any number of pieces for one action, without listing every combination |
| `Project.sheets` | Score sheets: rows with a value, a preview and an action per player |

## Changes to the interface, and why

- `src/play`: choosing several pieces (`useSelections.ts`), clicking a score sheet (`sheetChoices.ts`), the log of rolls (`story.ts`), chips that show only numbers when names do not fit (`SeatStrip.tsx`), the hint of a choice (`ActionBar.tsx`).
- `src/table`: rolling dice (`stage/useDiceMotion.ts`), dice faces, check marks, score sheets (`sheets.ts`, `draw/sheet.ts`).
- `src/design`: score sheets in the tree, on the table and in the inspector (`edits/sheets.ts`, `SheetInspector.tsx`), optional columns, faces of a die.
- `workspaceState.ts`: every new project gets its own ID. Before, all projects made from a template had the same one.

## What the presentation data could not express

Solved generally: a table of values per player; a value that shows what a move would bring; a move offered on a cell; dice that show nothing before the first roll; room for five dice next to a tall sheet (group zones centre their pieces).

Still open: nothing that Yacht dice needs.

## Found by building the table in Design

- The first copy of a piece on the table now has the ID of its kind, as in the samples.
- IDs of zones made in Design are generated, so the sample's script gives them their names in the rules (`ids` in `yacht-rules.json`). Designers never see them. In Part E rules are made in the editor and use the generated IDs directly.

## Speed

230 steps/s at first: named values that refer to each other were calculated again at every reference. They are now calculated once per state: about 3,500 steps/s for 2 players, Regicide from 7,600 to 9,500 on the same day. 1,000 bot iterations take about 9 s for Yacht dice (goal for Regicide was 3 s); its decisions branch widely, which the bots (step 6) have to handle.
