# How each rule of Dice town is expressed: paper test

Checked against `rule_contract.md` with the additions made for Yacht dice, and with those planned for Hex (`cells`). **Missing** is marked and listed at the end.

## Project data

- **Cards:** 19 definitions with `colour`, `symbol`, `rolls` (as printed), `low`, `high`, `cost`; each with one clause that names its template and parameters. **Dice:** `die-1`, `die-2`.
- **Zones:** `market`, a grid of 3 by 5 with one pile per cell; per player `town` (public row) and `landmarks` (public row of four); `dice` (public); `box` (hidden, never on the table).
- **Landmarks** have the states `building` and `built`.
- **Player attributes:** `coins`. **Game attributes:** `currentSeat`, `diceCount`, `rolledAgain`, `extraTurn`.
- **Named values:** `total` (sum of the dice rolled), `isDoubles`, per player `builtLandmarks`, `mayRollTwo`, `mayRollAgain`, `againOnDoubles` (all false), `symbolBonus` (0).

## Turn and setup

| Rule | Expressed as | Missing |
| --- | --- | --- |
| 1.2 | Standing rule: a player has four built landmarks: `endGame`. Score = built landmarks | |
| 2.1 to 2.3 | Setup effects deal from `box` to each player that takes part, because the number of players varies | |
| 3.1, 3.2 | Step `roll`: actions `roll-one` and `roll-two`, the second with the condition `mayRollTwo` of the acting player | |
| 3.3 | Step `again`: actions `roll-again` (condition `mayRollAgain` and not `rolledAgain`) and `go-on`. It is passed over when `mayRollAgain` is false | |
| 4 | Entering step `income` is the event the cards react to | |
| 5.1, 5.2 | Step `build`: action `build` with one move per market cell whose top card can be paid and is allowed; the cost is the card's; `finish` with one move per own landmark; `build-nothing` | |
| 5.3 | Filter of the generated moves | |
| 6.1 | `extraTurn` is set by the clause of the Amusement Park; the next player is chosen by it | |

## The cards: templates

Each clause is mapped by hand to a template with parameters and triggers once per copy in a town. The condition of every trigger asks whether the card lies in a town, so that cards in the market do nothing.

| Template | Text pattern | Cards |
| --- | --- | --- |
| T1 | When anyone rolls {low} to {high}, get {n} coins from the bank. | 5 |
| T2 | When you roll {low} to {high}, get {n} coins from the bank. | 2 |
| T3 | When you roll {low} to {high}, get {n} coins from the bank for each {symbol} card you own. | 3 |
| T4 | When another player rolls {low} to {high}, take {n} coins from that player. | 2 |
| T5 | When you roll {low} to {high}, take {n} coins from each other player. | 1 |
| T6 | When you roll {low} to {high}, take {n} coins from one other player. | 1 |
| T7 | When you roll {low} to {high}, exchange one of your cards for a card of one other player, not {symbol} cards. | 1 |
| T8 | You may roll two dice. | 1 |
| T9 | Your {symbol} and {symbol} cards earn {n} more. | 1 |
| T10 | After a turn in which you rolled doubles, take another turn. | 1 |
| T11 | Once each turn, you may roll again. | 1 |

**11 templates for 19 cards; four of them carry 12 cards.** T1 and T2 differ only in who rolls. By R13 they stay two templates, because "anyone" and "you" are different scopes; the same goes for T2 and T5, which differ in where the coins come from. T8, T9 and T11 start a modifier when the landmark is finished: on the condition or value named above, for its owner. T10 sets `extraTurn`.

| Rule | Expressed as | Missing |
| --- | --- | --- |
| 4.1 | One trigger per copy; `total` between `low` and `high` | |
| 4.2 to 4.5 | Whose roll it is: the seat whose `town` holds the card, compared with `currentSeat` | 1 |
| 4.6 | `order` of the triggers: red 1, blue and green 2, purple 3 | |
| 4.7 | The amount is the smaller of the debt and the payer's coins; nothing when it is 0 | |
| 4.8 | The order among red cards depends on where their owners sit. `order` is a fixed number today, and equal orders ask the player | 2 |
| 4.9 | `symbolBonus` of the owner, 0 or 1 by modifier, added for the symbols bread and cup | |
| A10 | Several blue and green cards at once: the contract asks the player for the order of equal effects. With ten cards that would be ten questions without meaning | 2 |
| T7 | Two prompts, own card and other card. With five equal Wheat Fields the same answer is offered five times | 3 |

## What is missing

Each names at least one other game or common mechanic that needs the same.

1. **Whose zone a piece is in.** `zoneSeat {zoneId}`. It can be written by comparing with every player's copy, but every card needs it, and `componentOwner` does not change when a card is bought. *Also:* whose court or discard pile a piece lies in, The King is Dead; whose row in Sealed letters.
2. **The order of triggered effects.** `trigger.order` may be an expression, evaluated for each source; and `trigger.equalOrder: "ask" | "any"`: with `"any"` effects of the same order run one after another without a question, in the order of the pieces. *Also:* reactions of several players in turn order, as when a player leaves the round in Sealed letters; initiative; the income of any game about building an engine.
3. **One option per kind.** `distinct {of,by}`: the first of every group of items with an equal value. The King is Dead needs it as well.
4. **Presentation: the towns of all players at once.** A per-player zone has one place on the table and shows the copy of the player who looks; the other towns are not to be seen. A zone may name a place for each other player, seen from the one who looks: next, second next, third next. *Also:* the courts and discard piles in The King is Dead; the open cards of the others in almost every game.
5. **Presentation: equal cards together.** A row of twenty cards is unreadable. A row or group may put equal cards on one pile with their number. *Also:* the followers in a region of The King is Dead; the supply of deck-building games.
6. **Presentation: the look of a state.** An unfinished landmark must be readable, with its cost, but look unfinished. Today a state shows the front or the back. *Also:* cards that are used up or turned sideways until the next turn, a common mechanic.
7. **Presentation: the card's text from its clauses.** The text on the card must be the text of its clauses (R1, R15). Today it is a second copy that can differ. *Also:* every game with card text; Regicide's enemies and all of step 5.
8. **A pile in a grid cell** shows its number of cards. The number exists for zones only. *Also:* card markets in general; stacks of pieces on the cells of a board, as in draughts.

Everything else, among it two dice, one more roll, paying only what one has, the raised price, the market and winning at once, can be written with the contract as it is.
