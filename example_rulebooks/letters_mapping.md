# Sealed letters against the contract: paper test

Checked against `rule_contract.md` as of 29 December, including the additions for Yacht dice (states, empty values, choosing several pieces). **Missing** is marked and listed at the end. Nothing is extended for this game now.

## Project data

- **Zones:** `deck` (hidden), `aside` (hidden, one card), `shown` (public, only with 2 players), `hand` per player (owner only), `front` per player (public row, in order), `reveal` per player (public, for the end of a round).
- **Cards:** 16 or 32, attribute `number`. Two table layouts, one per deck.
- **Player attributes:** `points`, `out`, `shielded`; part two: `bet` (a player, may be empty). **Game attributes:** `currentSeat`, `starter`; part two: `mustChoose` (a player, may be empty).

## Part one

| Rule | Expressed as | Missing |
| --- | --- | --- |
| 1.1, 1.2 | `points`; end condition: a player has 7, 5 or 4 by `count(seats)` | |
| 3.1 to 3.3, 3.5 | One template `new round`: all cards to `deck`, shuffle, one aside, three shown with 2 players, one card each, `out` and `shielded` reset. The setup step and the entry of the phase `round` both run it, so points stay by not being touched | |
| 3.4 | `starter`, set by the end of a round. The first one: a random seat; a die could be rolled, but there is none | 1 |
| 4.1 | Trigger on entering `turn`: top card of `deck` to the hand | |
| 4.2 | Core action `play`, one generated move per card in the own hand; the card goes to `front`; then the card's effect | |
| 7, Burden | The generated moves are filtered: with the Burden and Trade or Fresh start in hand only the Burden is offered. The filter compares the cards themselves (`componentDefinition`), not their numbers, because in part two other cards have the numbers 5, 6 and 7. A clear case of "a card that must be discarded" without anything new | |
| Card effects | A template per card, triggered after `play` when the played card is the source component. Definitions name their template | |
| 6, Trade | Prompt for a player, then the two cards change zones | |
| 5, Fresh start | Prompt for a player; their card to `front`; if it is the 8: `knock out`, else draw from `deck`, or from `aside` when it is empty | 2 |
| 4, Shield | `shielded` true; the entry of the own `turn` sets it false | |
| 3, Duel | Prompt for a player; both see both cards; the lower one is out | 3 |
| 2, Look | Prompt for a player, then a second prompt whose only option names the card. Only the asked player gets it, in full; that is how the contract shows a card to one player | 3 |
| 1, Guess | Two prompts, player and number 2 to 8; compare | |
| 8, Treasure | A trigger after `component.moved` into `front` of an 8: `knock out`. It covers playing it and most forced discards | 2 |
| 4.4 | After the turn: `while` the next seat is `out`, go on to its next. Expressible, a little clumsy | |
| 4.5 to 4.7 | The options of the prompt are filtered by `out` and `shielded`; `if` the list is empty, nothing | |
| 5.1 | Template `knock out`: `out` true, hand to `front` | |
| 6.1 to 6.3 | Standing rule for one player left; end condition of the round for the empty deck; hands move to `reveal`; `most` by number, then `most` by the sum in `front` | |

## Part two

| Rule | Expressed as | Missing |
| --- | --- | --- |
| 7.1, 7.2 | The second layout; 4 points from 5 players on | 4 |
| 7.3 | Numbers are attributes, so two cards with the same number need nothing | |
| 7.4 | `endGame` in the effect that gives the point | |
| 7.5 | A round in which everybody else starts as `out` | |
| 9, Accuse | As Guess, with a point; then an optional prompt to the other player. "Loses against the 8 at the end": the comparing value is a named value, 9 counts as 7.5, that is, all numbers doubled | |
| 7, Reverse duel | As Duel, the other way round | 3 |
| 6, Last word | In the template `knock out`, or a trigger after `attribute.changed` of `out` | |
| 5, Backing | Part of the comparing value | |
| 4, Decoy | `mustChoose`; the options of every prompt for a player are limited to it when it is possible; cleared after the next `play` | |
| 3, Wide look | One or two prompts. Choosing up to two *players* at once is not possible: `select` takes pieces | 5 |
| 2, Cross trade | Two prompts, then exchange, then an optional look | 5 |
| 0, Bet | `bet`; checked at the end of the round | |
| 0, Ambush | The effect of Guess looks into the chosen hand first. As a text on the Ambush card itself, "when another player's Guess chooses you", it has no event to react to | 6 |

## What is missing

1. **A random player.** `roll` needs a piece with states. A helper token with one state per player does it, but only for a fixed number of players.
2. **A reaction in the middle of an effect.** Triggers on events run after the whole move. So "however it is discarded" works for the 8, but "and the rest of that effect does not apply" must be written into Fresh start itself. This is the limit that Part D records in the design document.
3. **What a player knows.** A card shown through a prompt is seen, but the state does not remember that the player knows it now. At the table that is right: people remember. A bot must know it, or it plays Look and forgets the answer. Also, a prompt to look has no meaning of its own: the button "Seen" is an answer to a question nobody asked. An effect `show {components,to}` would say what it means, log it for the others without the card, and record the knowledge.
4. **More than six players.** The engine has no limit. The interface has six player colours, and its strip and score table are laid out for few players.
5. **Choosing several players,** or several values, for one move. `select` takes pieces only.
6. **An event "player was chosen",** so that a card in a hand can react to being chosen by another card.

Points 1, 3 and 5 are general and small. 2 and 6 belong together: windows inside effects. They are the hardest question this game asks, and step 5 has to answer it before cards can react to cards.

**Needed by a game built in this run?** Point 1 is not: Yacht dice rolls a real die for the start; in Hex, Dice town and The King is Dead the first player is given by the seats. None of the others is needed either.
