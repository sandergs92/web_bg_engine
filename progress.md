# Progress

## Current

- Step 1 engine core: done (`3753388`).
- Step 2 editor and local Play: done (`44a82a3`), interface milestone (`77dc3ce`, `6fd63c1`, `44e3345`).
- Step 3: runtime, both sample games and Play mode done (`plan.md`). The rule editors 3.11a-c are replaced by Part E.
- Part A: whole Regicide games for 1 and 2 seats, engine speed (71 to about 9,200 steps/s for 2-seat Regicide), done.
- Part B: done. The user accepted Play on 28 December; Design mode is rebuilt (tree, inspector, table, sheet, card faces, pictures, templates, autosave).
- S1 (faster playouts): done.
- Yacht dice: done (`docs/reports/yacht-dice.md`). Dice, choosing several pieces, values that may be empty, score sheets.
- Hex: H1 to H3a done (rules and mapping, cells, six-sided grids, connected groups, boards drawn and played on the table). No sample yet.
- Then Dice town, The King is Dead, Part D, Part E (`plan.md`). Nothing waits for the user.
- Tests: 822 engine, 483 editor, 193 browser, all passing. Typecheck, lint and the editor build pass.
- Speed for 2 players: Regicide about 11,700 steps/s, Yacht dice about 7,700.

## Where to resume

Paused by the user on 30 December, after H3a. No worker or reviewer is running and nothing is uncommitted, except the user's own PDFs in `example_rulebooks/`.

- **Next task:** run H3b of `docs/tasks/h.md`: six-sided grids, outline, left-out cells, side colours and cell names edited in Design, and table layouts that leave a zone out. The look is described in `ui_design.md` section 6. Then H4a, H4b, H5, the Hex report in `docs/reports/`, and this file and `context.md` up to date.
- **Half done:** Part H as a whole. The contract text for Dice town (`docs/tasks/t.md`) is in `rule_contract.md` but not built.
- **Owed to the user:** the report on Hex (contract additions, changes in `apps/editor/src`, presentation needs), later the same for Dice town and The King is Dead, and the full summary at the stop in Part E. All earlier questions are answered.
- **Asked of the user, blocks nothing:** a look at the card list at the top of `example_rulebooks/town_rules.md`.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted; eventCount condition item-context forwarding lacks a focused regression test although implemented. Direct supplied-context immutability is now covered at `be847b5`.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- For online play (step 7): `cause.moveId` in redacted events holds the index of the chosen option ("play:generated:3"), which shows where a card was in a hand.
- For online play (step 7): a rule may publish a hidden value itself: a move whose payload is calculated from a hidden card or die, or a trigger that writes it to a public attribute. The view leaves out moves that name a hidden piece, but not such results. The author decides this; a warning in the editor would help.
- A piece in a visible zone is known to every viewer in the engine's view, also when its state shows its back. The interface then calls it "Face-down card".
- 1,000 bot iterations of Yacht dice take 3.2 to 5.1 s, the goal is 3 s (`benchmarks.md`).
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
