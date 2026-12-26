# How each Regicide rule is expressed

Checked against `rule_contract.md`. "New" marks a contract extension this game needed. All names below belong to the project JSON; the engine knows none of them.

## Project data

- **Card attributes:** `suit` (clubs, diamonds, hearts, spades, none), `rank`, `value`, `attack`, `health`.
- **Zones:** `castle`, `tavern` (hidden stacks); `discard` (public stack); `enemy`, `attack`, `played` (public rows); `hand` (per seat, owner only); `jesters` (public pool, solo); hidden staging stacks `kings`, `queens`, `jacks`, `jesterBox`, `healing`.
- **Game attributes:** `currentSeat`, `damageDealt`, `spadesPlayed`, `immunityCancelled`, `owed`, `drawsLeft`, `drawSeat`, `jestersUsed`, `won`, `soloMayYield`.
- **Seat attribute:** `yielded` (new: `seatAttributes`).
- **Phases:** root `match` holding round `game` and an `end` phase; `game` holds turn `turn`, with step `attack` then step `suffer`, whose next phase is `turn`. Step `attack` has no end condition; its actions end it with `endPhase` (new).
- **Cap:** `maxAutomaticIterations` 1000.

## Rules

| Rule | Expressed with |
| --- | --- |
| 1.1 | `seatRange` 1 to 4 (new) |
| 1.2, 7.7 | `endGame` when `castle` is empty after a defeat; shared `score` and `result` (new: tied ranks, results) |
| 1.3, 8.4 | `sum` of hand with `by: value` (new) compared with `owed`, then `endGame` |
| 1.4 | On entering `attack`: if not `hasLegalMove(currentSeat)` (new), `endGame`. Not a standing rule, which would misfire after a last card is played |
| 2.x | Component attributes |
| 3.1 | Setup script (new in step 3): `shuffle` each staging stack, `forEach` card `moveComponent` to `castle` top |
| 3.2, 7.6 | `at(components(castle), -1)` moved to `enemy`. The last component is the top of a stack, and the Jacks are moved in last, so the first enemy is a Jack |
| 3.3, 3.4 | `if` on `count(seats)`; `repeat` for the Jesters; `shuffle` |
| 3.5 | `repeat` hand size, `forEach` seat, move the top of `tavern` to `perSeatZone(hand, item)` |
| 4.1, 4.2 | Phase loop; `suffer` sets `currentSeat` to `nextSeat` when it is done |
| 4.3 | `endPhase` with next phase `turn`, `currentSeat` unchanged |
| 5.1 to 5.5 | Core action with generated moves for the first card, then a `while` loop with a single-card prompt whose options are the cards that may join, plus a "done" option |
| 5.2 | Derived value: `sum(components(attack), value)` |
| 6.2, 6.3 | Derived value per suit: `attack` holds that suit and the enemy's suit differs or immunity is cancelled |
| 6.4 | Move `discard` to the hidden stack `healing` and `shuffle` it there, so that the log does not show the order ("no peeking"). Then `while` `drawsLeft` is above 0 and `healing` is not empty, move its top to `tavern` `"bottom"` (new). The rest goes back to `discard` |
| 6.5 | `while` with `drawsLeft`, `drawSeat` and `nextSeat`; stops when the deck is empty or all hands are full |
| 6.7, 7.2 | `if` in the damage formula |
| 6.8, 9.2 | `spadesPlayed` always grows; the derived value `shields` is 0 while a Spades enemy is immune |
| 7.4 | `if` damage equals health: `moveComponent` to `tavern` `"top"`, else to `discard` |
| 7.5, 9.5 | `forEach` over `played` and `attack` |
| 8.1 to 8.3 | Effect on entering `suffer`: `while` `owed` is above 0, prompt for one hand card (settle run, so it cannot be refused) |
| 9.1, 9.3 | `immunityCancelled`; Clubs double only while a play resolves |
| 4.4, 9.4 | Prompt with options generated over `seats` sets `currentSeat`, then `endPhase` with next phase `turn` |
| 10.1 | `endPhase` without a next phase: `suffer` follows |
| 10.2 to 10.4 | Core action whose condition counts other seats with `yielded` false. With no other seats the count is 0, which gives 10.3 |
| 11.1 | Not enforced |
| 12.1 | `if` in setup moves both Jesters to `jesters` |
| 12.2 to 12.5 | Shared template run through a `template` node (new) from a core action in `attack` and an optional prompt in `suffer` |
| 12.6 | 8.4 requires `jesters` to be empty; 1.4 needs nothing, because flipping is an available action. Flipping in `attack` ends with `endPhase` back to `attack`, which checks 1.4 again after the refill |
| 12.7 | `if` on `jestersUsed` choosing one of three `endGame` reasons |

No rule needs an engine concept that is specific to this game.
