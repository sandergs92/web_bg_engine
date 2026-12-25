# Regicide rules, restated for implementation

Rules source for the Regicide sample. Workers read this file, not the PDF.

- **Source ID:** `regicide-rulebook`, kind `rulebook`, title "Regicide rules (A4)".
- **Version:** `A4-2021-10-19` (creation date of `RegicideRulesA4.pdf`, 2 pages).
- **Citations:** `[p1]` and `[p2]` are PDF pages. `[A#]` marks a rule the PDF leaves open; the choice is explained under "Ambiguities resolved".
- Every authored rule in the project JSON names the rule numbers it implements.

## 1. Goal and end

1.1 The game is cooperative, for 1 to 4 players. [p1]
1.2 There are 12 enemies: 4 Jacks, 4 Queens and 4 Kings. All players win together at the moment the last King is defeated. [p1, p2]
1.3 All players lose together when a player cannot discard enough to cover the damage they suffer. [p1, p2]
1.4 All players lose together when a player, on their turn, can neither play a card nor yield. [p2]

## 2. Cards

2.1 The deck has 52 cards in four suits (clubs, diamonds, hearts, spades) plus 2 Jesters. [p1]
2.2 Number cards 2 to 10 are worth their number. [p1]
2.3 Animal Companions (aces) are worth 1. [p2]
2.4 A Jester is worth 0 and has no suit. [p2]
2.5 A defeated Jack, Queen or King that reaches a hand is worth 10, 15 or 20, both when played and when discarded to cover damage. Its suit power works as normal. [p2]

## 3. Setup

3.1 Shuffle the Kings, the Queens and the Jacks separately. Stack them face down with the Kings at the bottom, the Queens in the middle and the Jacks on top. This is the Castle deck. [p1]
3.2 Turn the top Castle card face up. It is the current enemy. [p1]
3.3 Shuffle the 2 to 10 cards, the 4 Animal Companions and the Jesters for the player count into the face-down Tavern deck. [p1]
3.4 Player count table [p1]:

| Players | Jesters in the Tavern | Maximum hand |
| ------- | --------------------- | ------------ |
| 1       | 0                     | 8            |
| 2       | 0                     | 7            |
| 3       | 1                     | 6            |
| 4       | 2                     | 5            |

3.5 Deal every player up to the maximum hand. [p1]
3.6 The first seat takes the first turn. [p1] [A2]
3.7 Discarded cards go face up to one shared discard pile. [p1]
3.8 Alone, both Jesters lie beside the table instead. See section 12. [p2]

## 4. Turn order

4.1 A turn has four steps: play or yield, suit powers, deal damage, suffer damage. [p1]
4.2 After step 4 the next player clockwise starts a turn at step 1. [p2] Clockwise is seat order.
4.3 A player who defeats an enemy skips step 4 and takes another turn against the new enemy. [p1]
4.4 After a Jester is played, its player chooses who takes the next turn. See 9.4. [p2]

## 5. Step 1: play or yield

5.1 The player plays one card, a pair with an Animal Companion (5.3) or a combo (5.4), or yields (section 10). [p1, p2]
5.2 The attack value is the total value of the cards played. [p1, p2]
5.3 An Animal Companion may be played alone or together with exactly one other card that is not a Jester. That card may be another Animal Companion or a captured enemy. [p2] [A3]
5.4 A combo is 2, 3 or 4 cards of the same number with a total of at most 10: pairs of 2 to 5, triples of 2 or 3, four 2s. Animal Companions never join a combo. [p2]
5.5 A Jester is always played alone. [p2]
5.6 Played cards stay on the table until the enemy is defeated. [p1]

## 6. Step 2: suit powers

6.1 Suit powers are mandatory. [p1]
6.2 Every suit among the played cards applies once, at the full attack value, even if two cards share that suit. [p2]
6.3 A power does nothing when its suit equals the enemy's suit, unless a Jester has cancelled the immunity. The value still counts as damage. [p2]
6.4 **Hearts:** shuffle the discard pile, then put that many of its cards face down under the Tavern deck without looking. The rest stays as the face-up discard pile. If there are fewer cards, all of them move. [p1] [A4]
6.5 **Diamonds:** starting with the current player and going clockwise, players draw one card each in turn until that many cards are drawn. A player at the maximum hand is skipped. Drawing stops without penalty when the Tavern deck is empty or every hand is full. [p1]
6.6 Hearts resolves before Diamonds when both apply. [p2]
6.7 **Clubs:** the damage of this play counts double. [p1]
6.8 **Spades:** the enemy's attack is reduced by the attack value of this play. Reductions from all players add up and last until the enemy is defeated. [p1]

## 7. Step 3: deal damage

7.1 Enemy values [p1]:

| Enemy | Attack | Health |
| ----- | ------ | ------ |
| Jack  | 10     | 20     |
| Queen | 15     | 30     |
| King  | 20     | 40     |

7.2 The attack value, doubled by Clubs when that power applies, is added to the damage already dealt to this enemy. [p1]
7.3 The enemy is defeated when total damage is at least its health. [p1]
7.4 If total damage equals its health exactly, the enemy goes face down on top of the Tavern deck. Otherwise it goes to the discard pile. [p1]
7.5 Then all cards played against that enemy go to the discard pile. [p1]
7.6 Then the next Castle card is turned face up as the new enemy. Damage, shields and cancelled immunity do not carry over. [p1] [A5]
7.7 If the defeated enemy was the last King, the players win at once. [p2]

## 8. Step 4: suffer damage

8.1 The current player suffers damage equal to the enemy's attack minus the active shields (6.8), never below 0. At 0 nothing is discarded. [p1] [A6]
8.2 The player discards cards from hand one at a time, face up, until their total value is at least the damage. [p2]
8.3 Discarding stops as soon as the damage is covered. [p2] [A7]
8.4 If the whole hand is worth less than the damage, the players lose (1.3). This is checked before the first discard. [p2] [A8]
8.5 An empty hand is allowed. [p2]

## 9. The Jester

9.1 A played Jester has attack value 0 and cancels the current enemy's suit immunity until that enemy is defeated. [p2]
9.2 Spades played earlier against a Spades enemy start reducing its attack once the immunity is cancelled. [p2]
9.3 Clubs played earlier against a Clubs enemy are not doubled afterwards. [p2] Hearts and Diamonds played earlier are not resolved afterwards either. [A9]
9.4 After a Jester, steps 3 and 4 are skipped and its player chooses any player, including themselves, to take the next turn. [p2] [A10]
9.5 The Jester stays with the played cards until the enemy is defeated (7.5). [p1]

## 10. Yielding

10.1 In step 1 a player may yield: steps 2 and 3 are skipped and step 4 follows. [p2]
10.2 A player may not yield if every other player yielded on that player's own last turn. [p2] A player who has not had a turn yet has not yielded.
10.3 Alone, a player may not yield. [p2] [A1]
10.4 Playing any card, including a Jester, clears that player's yield. [p2]

## 11. Communication

11.1 The PDF limits what players may say about their hands. [p2] The engine does not enforce this.

## 12. Solo play

12.1 Setup is as for any count, with one hand of at most 8 cards and both Jesters set aside. [p2]
12.2 A set-aside Jester can be flipped: discard the whole hand, then refill to 8 cards. If the Tavern deck runs out, refilling stops. [p2] [A11]
12.3 Refilling is not a Diamonds draw, so enemy immunity does not stop it. [p2]
12.4 Flipping does not cancel enemy immunity. [p2]
12.5 A Jester can be flipped at the start of step 1, before playing a card, or at the start of step 4, before suffering damage. Each Jester works once. [p2]
12.6 The losing checks in 1.3 and 1.4 wait while a Jester can still be flipped. [A12]
12.7 A win is Gold with no Jester used, Silver with one and Bronze with two. [p2]

## Ambiguities resolved

- **A1, solo yield.** 10.2 forbids yielding when "every other player" yielded on their last turn. Alone there are no other players, so the condition always holds and yielding is never allowed. The solo section lists its changes and none restores yielding. The project has a game attribute `soloMayYield`, default false, so a designer can switch it.
- **A2, first player.** The PDF picks the player who last committed regicide. The owner decides by seating that player first.
- **A3, companion with a captured enemy.** "One other card (except the Jester)" includes captured enemies.
- **A4, small discard pile.** The PDF gives no penalty for running out of cards to heal, as with drawing.
- **A5, carry-over.** Excess damage is not mentioned, and powers are described as lasting until the enemy is defeated.
- **A6, damage floor.** Shields above the attack do not heal or carry over.
- **A7, extra discards.** Discarding is only described as paying for damage, so it stops once the damage is paid.
- **A8, when the loss is checked.** Checking first gives the same result as discarding everything and failing.
- **A9, earlier red cards.** Red powers resolve at once when played, so nothing is left to resolve later.
- **A10, choosing yourself.** "Any player" includes the Jester's player.
- **A11, empty Tavern while refilling.** Treated like drawing from an empty deck.
- **A12, losing with a Jester left.** The flip is allowed before damage and before playing, so the player is not yet unable to continue.
