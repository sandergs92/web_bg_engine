# Progress

## Current

- Step 1 engine core: done (`3753388`).
- Step 2 editor and local Play: done (`44a82a3`), interface milestone (`77dc3ce`, `6fd63c1`, `44e3345`).
- Step 3: runtime, both sample games and Play mode done (`plan.md`). The rule editors 3.11a-c are replaced by Part E.
- Part A: whole Regicide games for 1 and 2 seats, engine speed (71 to about 9,200 steps/s for 2-seat Regicide), done.
- Part B: done. The user accepted Play on 28 December; Design mode is rebuilt (tree, inspector, table, sheet, card faces, pictures, templates, autosave).
- S1 (faster playouts): done. Now: Yacht dice, then Part C (`plan.md`). Nothing waits for the user.
- Tests: 726 engine, 430 editor, 155 browser, all passing. Typecheck, lint and the editor build pass.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted; eventCount condition item-context forwarding lacks a focused regression test although implemented. Direct supplied-context immutability is now covered at `be847b5`.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- For online play (step 7): `cause.moveId` in redacted events holds the index of the chosen option ("play:generated:3"), which shows where a card was in a hand.
- For online play (step 7): a rule may publish a hidden value itself: a move whose payload is calculated from a hidden card or die, or a trigger that writes it to a public attribute. The view leaves out moves that name a hidden piece, but not such results. The author decides this; a warning in the editor would help.
- A piece in a visible zone is known to every viewer in the engine's view, also when its state shows its back. The interface then calls it "Face-down card".
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
