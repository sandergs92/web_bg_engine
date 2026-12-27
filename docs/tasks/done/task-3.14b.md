Task 3.14b: Regicide attacks as project JSON, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: a sample JSON file may be as long as it needs; keep the test file under about 350 lines. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: example_rulebooks/regicide_rules.md sections 2, 4 to 7 and 9; regicide_mapping.md; rule_contract.md sections 1 to 3; apps/editor/src/samples/regicide.json; packages/engine/test/regicide-setup.test.ts. Do NOT read or touch the PDF.

CHANGE ONLY: apps/editor/src/samples/regicide.json, packages/engine/test/regicide-attack.test.ts (new), packages/engine/test/regicideFixtures.ts (new helpers: load the project, start a game, put given cards into given zones of a state by editing a copy, answer prompts).
No game logic in TypeScript, nothing Regicide-specific in the engine. If something cannot be expressed or the engine misbehaves, stop and report exactly what.

RULES TO ADD
- Derived values: enemyCard = at(components(enemy), -1); attackValue = sum of value over `attack`; powerHearts, powerDiamonds, powerClubs, powerSpades = `attack` holds a card of that suit and the enemy's suit differs or immunityCancelled; damage = attackValue, doubled with powerClubs; shields = 0 while the enemy's suit is spades and immunity is not cancelled, else spadesPlayed; enemyAttack = the enemy's attack minus shields, at least 0; handRoom per seat = maxHand minus the hand count.
- Core action `play` in step attack for the current seat: generated from the acting seat's hand, move component.move to `attack` at the end. Effect, in order:
  1. If the card is not a Jester, loop: while there are cards in hand that may join and the player is not done, ask that player (required) with one option per card that may join (type component.move to `attack`) plus an option type `attack.done` with payload {done:true}. May join: exactly one card played and it or the candidate is an ace, neither a Jester; or no ace among played and candidate, same rank as all played, rank 2 to 5, and total with it at most 10. After an ace pair nothing may join.
  2. The player's `yielded` becomes false.
  3. A Jester: immunityCancelled becomes true; move `attack` to `played`; ask the player (required) which seat goes next, one option per seat (type `seat.choose`, payload {seatId}); set currentSeat; endPhase to `turn`.
  4. Otherwise: if `attack` has a spade, add attackValue to spadesPlayed (always, also while immune); hearts if its power applies; then diamonds if its power applies; add damage to damageDealt; move `attack` to `played`; if damageDealt is at least the enemy's health the enemy is defeated, else endPhase without a target.
  - Hearts: nobody may see which card goes where, so do it in the hidden stack `healing`: move all of discard there, shuffle `healing`, then attackValue times while `healing` is not empty its top card to the bottom of tavern, then the rest of `healing` back to discard. Read attackValue into `drawsLeft` first, because it must not change.
  - Diamonds: drawsLeft = attackValue, drawSeat = currentSeat; while drawsLeft > 0, tavern is not empty and some seat has room: if drawSeat has room, it takes the top card and drawsLeft goes down; drawSeat = next seat.
  - Defeat: exactly the health: enemy to the top of tavern, else to discard. All of `played` to discard. damageDealt, spadesPlayed 0, immunityCancelled false. If castle is empty: won = true and endGame "Victory" (victory levels come in the next task). Otherwise the top of castle to `enemy` and endPhase to `turn` with currentSeat unchanged.
- Use separate effect templates for hearts, diamonds, defeat and clearing cards, called through `template` nodes.
- Step suffer stays without effects for now, but sets currentSeat to the next seat when entered (a phase trigger), so games go on.

ACCEPTANCE tests, one group per rule: each suit power, alone and in a combo at the full attack value; hearts before diamonds; hearts and diamonds with too few cards; after a hearts power no seat's redacted events tell the order of the healed cards in the tavern, and `healing` is empty; diamonds skipping full hands and going clockwise from the current player; ace alone, ace with a card, ace with ace, ace with a captured enemy, same suit once; combos allowed and refused (2s, 3s, 4s, 5s, 6s, ace in a combo); immunity for each suit; Jester cancels immunity, spades played before it count afterwards, clubs before it are not doubled afterwards, next seat chosen including oneself; damage adds up over turns; defeat by more, and exactly (the enemy is the top card of the tavern and is the next one drawn); values of captured enemies 10, 15, 20; same seat plays on after a defeat; last King wins; taking back a combo by declining restores the hand.

HINTS
- Expressions cannot call each other with arguments, except per-seat derived values. Put shared conditions in derived values that read `currentSeat`, for example `joinable`: the hand cards of the current seat that may join the cards in `attack`.
- A derived value never sees the caller's item, event or answer.
- The first card's move ends in `attack` before the action's effect runs, so `attack` already holds it.
- Declining a required prompt (move type `decision.decline`, empty payload) takes the whole play back; this is wanted.
- step attack: remove the temporary endCondition (null) and list `play` in its legalMoveIds.
- Run a quick timing: legalMoves for a full hand should take well under a second. Report it.
