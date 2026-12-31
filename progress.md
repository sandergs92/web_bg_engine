# Progress

## Current

- Step 1 engine core: done (`3753388`).
- Step 2 editor and local Play: done (`44a82a3`), interface milestone (`77dc3ce`, `6fd63c1`, `44e3345`).
- Step 3: runtime, both sample games and Play mode done (`plan.md`). The rule editors 3.11a-c are replaced by Part E.
- Part A: whole Regicide games for 1 and 2 seats, engine speed (71 to about 9,200 steps/s for 2-seat Regicide), done.
- Part B: done. The user accepted Play on 28 December; Design mode is rebuilt (tree, inspector, table, sheet, card faces, pictures, templates, autosave).
- S1 (faster playouts): done.
- Yacht dice: done (`docs/reports/yacht-dice.md`). Dice, choosing several pieces, values that may be empty, score sheets.
- Hex: H1 to H5 done (rules, both Design-built boards, pinned replay, random playouts, clicking with swap/undo/reload, screenshots and `docs/reports/hex.md`).
- Then Dice town, The King is Dead, Part D, Part E (`plan.md`). Nothing waits for the user.
- Tests: 864 engine, 517 editor, 205 browser, all passing. Typecheck, lint and the editor build pass.
- Speed for 2 players: Regicide about 11,600 steps/s, Yacht dice about 8,800, Hex about 6,100 (7 by 7) and 2,800 (11 by 11).

## Where to resume

- **Next task:** Part T, Dice town: run T2 of `docs/tasks/t.md`. Its contract text is in `rule_contract.md` but not built.
- **Owed to the user:** the reports for Dice town and The King is Dead, and the full summary at the stop in Part E. The reports on Yacht dice and Hex are in `docs/reports/`.
- **Asked of the user, blocks nothing:** a look at the card list at the top of `example_rulebooks/town_rules.md`.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted; eventCount condition item-context forwarding lacks a focused regression test although implemented. Direct supplied-context immutability is now covered at `be847b5`.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- For online play (step 7): `cause.moveId` in redacted events holds the index of the chosen option ("play:generated:3"), which shows where a card was in a hand.
- For online play (step 7): a rule may publish a hidden value itself: a move whose payload is calculated from a hidden card or die, a trigger that writes it to a public attribute, or an order of effects calculated from it, which shows in whether and how players are asked. The view leaves out moves that name a hidden piece, but not such results. The author decides this; a warning in the editor would help.
- A piece in a visible zone is known to every viewer in the engine's view, also when its state shows its back. The interface then calls it "Face-down card".
- 1,000 bot iterations take 3.5 to 4.5 s in Yacht dice with 2 to 4 players and 4.2 to 8.5 s in Hex; the goal is 3 s (`benchmarks.md`).
- The look depends on the order of the style sheets: Mantine's rules come after ours and win where both are equally specific. A build with several entry pages turned this around. Before the app is split into bundles, Mantine's styles belong in a cascade layer, and our own rules that have no effect today must go, so that the accepted look stays.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
