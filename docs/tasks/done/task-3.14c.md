Task 3.14c: Regicide damage, yielding, losing and solo play as project JSON, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: a sample JSON file may be as long as it needs; keep the test file under about 350 lines. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: example_rulebooks/regicide_rules.md sections 1, 8, 10, 12 and "Ambiguities resolved"; regicide_mapping.md; rule_contract.md sections 1 to 3; apps/editor/src/samples/regicide.json; packages/engine/test/regicideFixtures.ts and regicide-attack.test.ts. Do NOT read or touch the PDF.

CHANGE ONLY: apps/editor/src/samples/regicide.json, packages/engine/test/regicide-damage.test.ts (new), packages/engine/test/regicideFixtures.ts.
No game logic in TypeScript, nothing Regicide-specific in the engine. If something cannot be expressed or the engine misbehaves, stop and report exactly what.

RULES TO ADD
- Step suffer, one effect triggered after entering it: owed = enemyAttack. While owed > 0, solo Jesters are left and the player did not decline: ask (optional) to flip one (type `jester.flip`). Then, if the hand's total value is less than owed: won = false and endGame "Defeat: the damage could not be covered". Otherwise while owed > 0: ask the current player (required) for one hand card (component.move to discard), and lower owed by its value, not below 0. Finally currentSeat = the next seat. This replaces the temporary trigger.
- The loop condition of the discard must read the value of the chosen card through `answer` before or after the move, whichever works; the card keeps its attributes when it moves.
- Core action `yield` in step attack, custom move `turn.yield`, for the current seat. Condition: soloMayYield with one seat, or at least one OTHER seat has yielded false. Effect: yielded = true for the seat; endPhase without a target.
- Core action `flip` in step attack, custom move `jester.flip`: condition: `jesters` is not empty. Effect: the shared flip template, then endPhase to `attack`.
- Flip template: one Jester from `jesters` to `jesterBox` (used), jestersUsed + 1, the whole hand to discard, then draw from the top of tavern until 8 cards or the tavern is empty.
- Rule 1.4: an effect triggered after entering step attack: if not hasLegalMove(currentSeat): won = false, endGame "Defeat: no card to play and yielding is not allowed".
- Victory: endGame "Victory" with two or more seats. Alone "Gold Victory", "Silver Victory" or "Bronze Victory" for 0, 1 or 2 Jesters used.

ACCEPTANCE tests: damage equal to, below and above the shields; paying one card per move and stopping when covered; Jester worth 0 and ace 1 as payment; paying with an exact and an over-payment; empty hand after paying; refusing to pay is a rejected move and changes nothing; both ways to lose, each with everybody rank 1 and result loss; yield limit with 2, 3 and 4 seats, a Jester changing the order, playing clears it; alone yielding is refused and allowed with soloMayYield; flips in both steps, twice per game, flip against a Diamonds enemy refills, flip does not cancel immunity, the loss check after a refill from an empty tavern, a flip that saves the player from losing; the three victory levels and the shared victory, everybody rank 1 and result win; when played cards are the last in hand the game does not end at that moment.

HINTS AND EXTRA TESTS
- An effect that must happen on entering a step is a template with trigger {eventType:"phase", timing:"after"} and a condition on currentPhase or eventPayload phaseId. Its prompts belong to the settle run, so a required one cannot be refused.
- After an optional prompt was declined, `answer` ["declined"] is true.
- hasLegalMove may be used in effects and trigger conditions, not in core action conditions.
- The current seat is the attribute `currentSeat`; when a phase effect runs, eventActor is null.
- Include replay tests (replayMoves or replayGame) for: a damage payment over several cards, a yield round, a solo flip in each step, a lost and a won game.
- Check every new test by temporarily breaking the rule it covers in the JSON, then restore the JSON. Say in the report that you did.
- Split the tests over two files if they pass about 400 lines.
