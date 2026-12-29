# How each rule of The King is Dead is expressed

Checked against `rule_contract.md`. "New" marks a contract extension this game needed; each is general and listed at the end. All names below belong to the project JSON; the engine knows none of them.

## Project data

- **Regions:** eight public pool zones `moray`, `strathclyde`, `lancaster`, `northumbria`, `gwynedd`, `warwick`, `essex`, `devon`, polygons on the table, with the 13 borders as `zone` adjacency links. A region holds its followers and, once settled, its disc.
- **Other zones:** `supply`, `france` (public pools); `space1` to `space8` (public rows, one region card each, plus a negotiation disc); per seat `hand` (owner only), `discard` (stack, owner only, top card public: new), `court` and `discs` (public pools). Hidden and not shown in Play: `bag`, `regionDeck`, `cunningDeck` (stacks), `box` (pool).
- **Followers:** three token definitions with attributes `kind: "follower"` and `faction`. **Discs:** `kind: "control"` with `faction`, `kind: "instability"`, `kind: "negotiation"`.
- **Region cards:** attribute `region` (a zone ID) and states `up` and `down` (new: effects can set a state).
- **Action cards:** attributes `kind: "action"`, `action` (support, assemble, negotiate, …) and `faction` where it applies. Each card's icon names the effect template of its action; playing and Spy both run "the effect of this card" (new).
- **Game attributes:** `currentSeat`, `passes`, `actionCount`, `advanced` (setting), `ending`, `winnerTeam`; the last action for 10.6: `lastKind`, `lastSeat`, `lastRegionA`, `lastRegionB`, `lastIntoA1`, `lastIntoA2`, `lastIntoB1`, `lastIntoB2`; working values of a swap in progress with the same names and the prefix `now`.
- **Seat attributes:** `team`, `lastActionAt`, `finishedAt`, `plotFaction`.
- **Phases:** root `match` with round `game` and an `end` phase. `game` holds turn `turn` (next: itself), phase `struggle` (next: `turn`) and phase `coronation` (next: `end`).

## Named values

| Value | Formula |
| --- | --- |
| `regions` | The list of the eight zone IDs |
| `openRegions` | Regions without a disc (5.5) |
| `controlled` per faction | Regions holding a control disc of that faction; three values, one per faction |
| `scottishReach`, `welshReach`, `englishReach` | Open regions next to a region the faction controls, or next to its home region while that is open (10.1) |
| `contestedSpace` | The first of `space1` to `space8` whose card is up (6.1) |
| `playable` per seat | Cards in hand other than Plot (4.3, 11.5) |
| `power` | Factions ordered by 100 × regions controlled + the number of the last space they won (8.1, 8.2) |
| `first`, `second` | The strongest faction, and the next one, or null when two tie for second (A8) |
| `support1`, `support2` per seat | `courtCount` of `first` and of `second`; `support2` is 0 when there is no second faction (A8) |
| `courtCount` per seat and faction | Followers of the faction in the court, plus 1 when the seat holds Plot and chose this faction (`plotFaction`); three values, one per faction. All values below use it, so Plot counts in both endings (11.5, A15) |
| `sets` per seat | The smallest of the three `courtCount` values of the seat, or of the sums of its team's with four players (7.1, 9.4) |
| `holdsPlot` per seat | 1 when Plot is in the seat's hand, else 0; revealed when the winner is decided (11.5) |

## Rules

| Rule | Expressed with |
| --- | --- |
| 1.1 | `seatRange` 2 to 4 |
| 1.2, 6.3 | After an instability disc is placed: if `france` is empty, `endGame` with the invasion reason |
| 1.3 | `struggle` ends in `coronation` when no space has a card that is up |
| 2.x, 3.1 to 3.8 | Component quantities; setup script: `if` on `count(seats)`, `moveComponent`, `shuffle` of `bag` and `regionDeck`, `repeat` and `forEach` over regions |
| 3.9, 4.1, 4.2 | `currentSeat` and `nextSeat`; core actions `play` and `pass` in `turn`, each ending with `endPhase` |
| 4.3 | On entering `turn`: if `playable` is empty, run the pass template. No choice is offered because there is none |
| 4.4 | `passes`: a pass adds 1, an action sets 0. When it equals the number of seats, `endPhase` to `struggle` |
| 5.1 to 5.3 | `play` moves a card from the hand to the top of the player's `discard` and runs the effect of that card (new). The top card of `discard` is public, the rest is for its owner (new) |
| 5.4 | Prompt with one option per region and faction (new: `distinct`), over the followers in open regions; skipped when there are none |
| 5.5 | Every option list starts from `openRegions` |
| 5.6 | Per action: an `if` on whether a full choice exists, else the smaller version |
| 6.1 to 6.5 | Effect on entering `struggle`: `most` and `ties` over the factions by their count in the contested region; `forEach` returns the followers; the card's state is set to `down` (new) |
| 7.1 to 7.2 | `scoring`: `sets` × 1000 + `lastActionAt` |
| 8.1 to 8.5, 11.5 | `scoring`: `support1` × 10,000,000 + `support2` × 10,000 + `holdsPlot` × 5,000 + (1,000 − `finishedAt`), or 0 for the last part when the hand was never emptied. The Plot term lies between 8.4 and 8.5: it decides only between players who are tied on both leading factions, and always before the empty hand does. There is one Plot card, so it never ties |
| 9.1 | Seat attribute `team`, set in the setup script to the seat's number modulo 2 with four seats, else to its own number. The engine knows no teams |
| 9.4 to 9.6 | Score per team: `sets` over the sum of both courts for an invasion; the better member for a coronation, with that member's own Plot term (A15: the holder's team wins); `finishedAt` of a team is the later of the two |
| 9.2 | Hands are owner only |
| 10.1 | One template with a `faction` parameter: prompt over the faction's reach, then `repeat` twice, move one from the supply if there is one |
| 10.2 | `forEach` faction: if the supply has one, prompt over `openRegions` |
| 10.3 | Two prompts over the cards that are up and share no space with a negotiation disc; swap with two `moveComponent`; a prompt for the disc when the player has one |
| 10.4, 10.5 | Prompts for the first follower, then the second in another (bordering) region, one option per region and faction; the moves; the swap is stored in the `last…` attributes |
| 10.6 | Options that reverse the stored swap are left out while `lastSeat` is another seat and `lastKind` is the same action |
| 11.1 | Setup with the setting `advanced`: other card sets, `cunningDeck` dealt with `repeat` |
| 11.2 | Prompt over the top cards of the other seats' `discard`, without Spy and Plot; then the effect of the chosen card (new) |
| 11.3 to 11.13 | Built from the same parts as section 10; see the notes below |
| 11.5 | On entering `coronation`, or before an invasion ends the game: a prompt to the holder for a faction, stored in `plotFaction` |

Notes on the cunning cards:

- **Aid:** `most` over the factions by their number in the supply; a prompt only when `ties`.
- **Influence, Dispute, Edict:** the swap template of 10.4 with parameters: the faction on one side, the numbers on both sides, and whether the regions must border.
- **Quell, Muster:** one template with a `faction` parameter. **Suppress** is its own.
- **Resist:** the template of 10.1 with two prompts for the faction of each follower.

## Contract extensions

1. **`setState`** effect: `{componentId, stateId}`, with the event `component.stateChanged`. The design document lists "set state" among the effects.
2. **`distinct {of, by}`** expression: the first item for each different value of `by`. It turns 30 equal choices into one per kind.
3. **Public top card:** `ZoneDefinition.topVisible` on a stack. The top component is public, whatever the zone's own visibility.
4. **`componentEffect {componentId}`** effect: runs the effect templates that a component's definition refers to by icon, keyword or mapped clause, with its parameters. It is how a card is played, and how Spy copies one.

Turn memory across turns (10.6) needs no extension: the last action is remembered in attributes that the effects set. The choice before scoring (11.5) is a prompt in a phase before `end`.

## What everybody must see at once

The courts of all players and the top cards of all their discard piles are open, and the game is unplayable without them: one plays against the others' courts, and Spy and the ban on undoing (10.6) need the discard piles. A per-player zone shows only the copy of the player who looks. This is the same need as point 4 of `town_mapping.md`: a zone names a place for each of the other players. It is built for Dice town and used here.

## Which other games the extensions serve

1. `setState`: Yacht dice and Dice town (built already for them), any card that is flipped or turned.
2. `distinct`: Dice town, where equal cards are exchanged; any choice among many equal pieces.
3. A public top card: the discard pile of most card games, where only the last card may be seen.
4. `componentEffect`: Dice town could run a card's clauses by it; "copy the effect of another card" is common in card games.

