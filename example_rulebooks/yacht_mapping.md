# How each rule of Yacht dice is expressed

Checked against `rule_contract.md`. "New" marks an addition to the contract; each is general and listed at the end. All names below belong to the project JSON.

## Project data

- **Pieces:** five dice `die-1` to `die-5`, six numbered faces, and one die `start-die`.
- **Zones:** `rolled` (group, public: the dice of the last roll), `kept` (row, public: the dice that were kept), `start-dice` (helper). At the start all dice are in `rolled` and show no face.
- **Score sheet** (new): one column per player, a row per box, totals and bonus.
- **Seat attributes:** thirteen boxes `ones` … `sixes`, `threeKind`, `fourKind`, `fullHouse`, `smallStraight`, `largeStraight`, `fiveKind`, `chance`, numbers that may be empty (new) and start empty; `extraFives` 0; `startRoll` 0 (helper).
- **Game attributes:** `rolls` 0 (rolls made this turn), `currentSeat`.

## Named values

- `diceSum`; `numbersRolled` (the numbers 1 to 6 that occur); `mostEqual` (3, 4 or 5 …); `hasFullHouse`, `hasSmallStraight`, `hasLargeStraight`, `isFiveKind`. All are null before the first roll of a turn.
- Per player: `extraRule` (5.1 applies), `upperOpen` (the upper box of the number is empty), `kindsOpen`; for each box `<box>Now`: null unless the player is to act, has rolled, the box is empty and allowed by 5.3; else what it would score.
- Per player: `upperSum`, `upperBonus`, `upperTotal`, `lowerTotal`, `extraPoints`, `grandTotal`; `boxesFilled`.

## Rules

| Rule | Expressed as |
| --- | --- |
| 1.2 | `seatRange` 1 to 4 |
| 1.3 | Setup step: while more than one player has the highest `startRoll`, those players roll `start-die` (new effect `roll`) and store its value (new expression `shownValue`); the others drop to 0 |
| 1.4, 6.1 | Phase tree: `game` › `turn` (active `currentSeat`); `turn` ends into itself until every player has 13 boxes, then `end` |
| 2.1 | Core action `roll-all`, condition `rolls` = 0: move all dice to `rolled` and roll each |
| 2.2 to 2.4 | Core action `roll-again`, condition `rolls` 1 or 2: one move with a selection (new) `keep` of 0 to 4 of the five dice, proposed: those in `kept`. Effect: kept dice go to `kept`, the others to `rolled` and are rolled |
| 2.5 to 2.7 | One core action per box, `score-<box>`, condition `<box>Now` is not null: sets the box to that value, then the turn ends. 0 is a value like any other |
| 3.1, 4.x | The `<box>Now` values |
| 3.2 | `upperBonus` |
| 5.x | `extraRule` and the steps in the conditions of the `<box>Now` values; the effect adds 1 to `extraFives` when the rule applies and `fiveKind` is 50 |
| 6.2, 6.3 | `scoring.score` = `grandTotal`, `showScores`, equal scores share a rank |

## Additions to the contract

1. **States can be set and rolled:** effects `setState {componentId,state}` and `roll {componentId}`, events `component.stateChanged` and `component.rolled`. The Part C game needs `setState` as well.
2. **What a piece shows:** expression `shownValue {componentId}`.
3. **Values that may be empty:** `AttributeDefinition.optional`.
4. **Choosing several pieces for one action:** `select` on a move.
5. **Score sheets:** presentation data for a table of values per player on the table, with a value that shows what an empty box would score, and a link to the action that fills it.
