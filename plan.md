# Build plan — Parts A to E

The user lifted the stop after step 3 on 26 December. Read `rule_contract.md` before every engine task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

Steps 1 to 3 are done, except the rule editors 3.11a to 3.11c, which Part E replaces. Their commits are in `history.md`.

## Part A: finish step 3 — done

- A1a, A1b `a335fcf`; A2a, A2b1 `e95344c`; A2b2 to A2b4 `cdf73aa`; A2b5 `1f24075`; A1c, A1d (see `history.md`)

## Part B: rebuild the interface — current

Read `ui_design.md` before every task here. Presentation data: `rule_contract.md` section 7.

- B1 presentation data: types and validation in the engine
- B2 Mantine, theme, tokens, canvas palette with contrast tests
- B3 workspace: redo in Design and Play, import and export, project names
- B4a table camera: fit, zoom, pan
- B4b scene: zones, stacks, labels, counts, the hand tray
- B4c scene: pins, highlights, legal targets, hit testing
- B5a drawing: cards (faces, backs, symbols)
- B5b drawing: tokens, dice, boards, zones, labels
- B6a choices: which options are pieces, zones or cells, and which are buttons
- B6b TableStage: pointer, wheel, keyboard, tooltip, focus proxies, zoom controls
- B6c movement between scenes, drag preview, reduced motion
- B7a shell: top bar, project menu, dialogs, theme switch
- B7b debug drawer
- B8a Play: status bar, seat strip, action bar, summary
- B8b Play: right panel with log, table values and rules
- B8c log sentences: grouped by turn, net movements, no helpers
- B9 presentation data of Regicide and tic-tac-toe
- B10 browser tests on the new interface, `no-ids.spec.ts`, `npm run shots`
- **Stop for the user:** before and after screenshots in `docs/ui/`
- B11 and later: Design mode (tree, inspector, canvas editing, templates), planned after the user's reply

## Later parts

- Part C: The King is Dead, second edition, as project JSON.
- Part D: second paper test, then update `design_doc.md` (orchestrator only).
- Part E: the rule editors from `authoring_design.md`. **Stop for the user** once tic-tac-toe is authored in the editor.
