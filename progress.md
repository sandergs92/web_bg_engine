# Progress

## Current

- Step 1 engine core: done (`3753388`).
- Step 2 editor and local Play: done (`44a82a3`), interface milestone (`77dc3ce`, `6fd63c1`, `44e3345`).
- Step 3: runtime, both sample games and Play mode done (`plan.md`). The rule editors 3.11a-c are replaced by Part E.
- Part A: whole Regicide games for 1 and 2 seats, engine speed (71 to about 9,200 steps/s for 2-seat Regicide), done.
- Tests: 669 engine, 416 editor, 25 Playwright, all passing. Typecheck, lint and editor build pass.
- Parts A to E of `plan.md` are under way; Part B is current.

## Blocked

None.

## Known issues

- Nonblocking: public apply lacks a mocked envelope-metadata failure test; phase validation boundary values actionBudget 0/max-safe and max-safe cap lack explicit tests although accepted; eventCount condition item-context forwarding lacks a focused regression test although implemented. Direct supplied-context immutability is now covered at `be847b5`.
- Step 1 conservatively omits some private/modifier/window/object-valued public details until later visibility models exist.
- Default `board.png`/`card-back.png` are replaceable strings without bundled assets.
- For online play (step 7): `cause.moveId` in redacted events holds the index of the chosen option ("play:generated:3"), which shows where a card was in a hand.
- A piece in a visible zone is known to every viewer in the engine's view, also when its state shows its back. The interface then calls it "Face-down card".
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- B8b/B8c and the follow-up log fixes are implemented but uncommitted and awaiting review. Browser tests rewrote tracked screenshots; those files were left unrestored under the no-revert rule.
