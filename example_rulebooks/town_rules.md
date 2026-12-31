# Dice town: rules, restated for implementation

Rules source for the sample "Dice town". Workers read this file, not the PDFs. The original's name, texts and artwork are not used anywhere; the names of the cards are ordinary words for buildings.

- **Source ID:** `town-rulebook`, kind `rulebook`, title "Dice town: rules". Card texts have the source `town-cards`, kind `component`.
- **Version:** `2016-08-17` (date of the user's scan of the rulebook, 16 pages; pages 4 to 7 and 14 were read as pictures). Only the base game: 108 cards, 2 to 4 players.
- **Citations:** `[p6]` is a page of the scan. `[A#]` marks a rule the rulebook leaves open or where the sources differ; see "Ambiguities resolved". Two other sources helped: a sheet with card effects, and an online summary of the same rules.

## The cards

Checked by the user on 31 December against the scan and the card sheet: colours, roll numbers, costs, counts, amounts and symbols are all correct.

Colours, roll numbers, costs and symbols are read from the small card pictures on page 14; the amounts are too small there and come from the sheet with card effects.

| Card | Colour | Rolls | Cost | Symbol | Cards | Amount |
| --- | --- | --- | ---: | --- | ---: | --- |
| Wheat Field | blue | 1 | 1 | wheat | 6 + 4 to start | 1 from the bank |
| Ranch | blue | 2 | 1 | cow | 6 | 1 from the bank |
| Bakery | green | 2–3 | 1 | bread | 6 + 4 to start | 1 from the bank |
| Café | red | 3 | 2 | cup | 6 | 1 from the player who rolled |
| Convenience Store | green | 4 | 2 | bread | 6 | 3 from the bank |
| Forest | blue | 5 | 3 | gear | 6 | 1 from the bank |
| Cheese Factory | green | 7 | 5 | factory | 6 | 3 from the bank per cow |
| Furniture Factory | green | 8 | 3 | factory | 6 | 3 from the bank per gear |
| Mine | blue | 9 | 6 | gear | 6 | 5 from the bank |
| Family Restaurant | red | 9–10 | 3 | cup | 6 | 2 from the player who rolled |
| Apple Orchard | blue | 10 | 3 | wheat | 6 | 3 from the bank |
| Fruit and Vegetable Market | green | 11–12 | 2 | fruit | 6 | 2 from the bank per wheat |
| Stadium | purple | 6 | 6 | tower | 4 | 2 from every other player |
| TV Station | purple | 6 | 7 | tower | 4 | 5 from one other player |
| Business Center | purple | 6 | 8 | tower | 4 | exchange a card |
| Train Station | landmark | – | 4 | tower | 4 | – |
| Shopping Mall | landmark | – | 10 | tower | 4 | – |
| Amusement Park | landmark | – | 16 | tower | 4 | – |
| Radio Tower | landmark | – | 22 | tower | 4 | – |

12 × 6 + 3 × 4 = 84 cards for the market, 2 × 4 to start with, 4 × 4 landmarks: 108.

## 1. Goal and players

1.1 For 2 to 4 players. [p14]
1.2 Whoever first has built all four of their landmarks wins, at once. [p7] [A1]

## 2. Setup

2.1 Each player gets a Wheat Field, a Bakery and one of each landmark. Landmarks start under construction. [p4]
2.2 The 84 other cards form the market, one pile per card, ordered by roll number. Cards left over from the starting ones are not used. [p4]
2.3 Each player gets 3 coins. [p4]
2.4 One player begins; play goes clockwise. [p4] [A2]

## 3. A turn: roll

3.1 Roll one die. [p4]
3.2 With a Train Station you may roll two dice instead; their sum counts. [p4]
3.3 With a Radio Tower you may roll again once in your turn, with the same number of dice. The second roll counts. [p4, p14]

## 4. A turn: income

4.1 Every card whose number was rolled works, once per copy. [p5, p6]
4.2 Red cards take coins from the player who rolled. They never work on their owner's own roll. [p5]
4.3 Blue cards get coins from the bank on everybody's roll. [p5]
4.4 Green cards get coins from the bank on their owner's roll only. [p5]
4.5 Purple cards work on their owner's roll only. [p5]
4.6 Order: red, then blue and green, then purple. [p5, p6]
4.7 A player who cannot pay everything pays what they have; the rest is forgotten. Nobody goes below 0. [p6]
4.8 When one player owes several players, the one to their right is paid first, in full if possible, then counterclockwise. [p6]
4.9 With a Shopping Mall each of your bread and cup cards earns 1 more. For red cards this means that the other player pays 1 more. [p6, p14]
4.10 The bank never runs out. [A3]

## 5. A turn: build

5.1 You may build one card or finish one landmark, not both. You pay its cost to the bank. [p7]
5.2 A built card comes from the market into your town. An empty pile stays empty. [p7]
5.3 You may own several copies of a card, but only one of each purple card. [p7]
5.4 A finished landmark is turned over and works from now on. [p7] [A4]
5.5 Landmarks can be finished in any order. [p7]

## 6. A further turn

6.1 With an Amusement Park, a turn in which you rolled doubles is followed by another turn of yours. [p14] [A5]

## Card texts in the controlled vocabulary

One clause per card. "When" names the event; "must" is never written, because every effect without "may" is forced (R3). "Anyone" and "you" are different scopes and never mixed (R13).

| Card | Text |
| --- | --- |
| Wheat Field | When anyone rolls 1, get 1 coin from the bank. |
| Ranch | When anyone rolls 2, get 1 coin from the bank. |
| Forest | When anyone rolls 5, get 1 coin from the bank. |
| Mine | When anyone rolls 9, get 5 coins from the bank. |
| Apple Orchard | When anyone rolls 10, get 3 coins from the bank. |
| Bakery | When you roll 2 to 3, get 1 coin from the bank. |
| Convenience Store | When you roll 4, get 3 coins from the bank. |
| Cheese Factory | When you roll 7, get 3 coins from the bank for each cow card you own. |
| Furniture Factory | When you roll 8, get 3 coins from the bank for each gear card you own. |
| Fruit and Vegetable Market | When you roll 11 to 12, get 2 coins from the bank for each wheat card you own. |
| Café | When another player rolls 3, take 1 coin from that player. |
| Family Restaurant | When another player rolls 9 to 10, take 2 coins from that player. |
| Stadium | When you roll 6, take 2 coins from each other player. |
| TV Station | When you roll 6, take 5 coins from one other player. |
| Business Center | When you roll 6, exchange one of your cards for a card of one other player, not tower cards. |
| Train Station | You may roll two dice. |
| Shopping Mall | Your bread and cup cards earn 1 more. |
| Amusement Park | After a turn in which you rolled doubles, take another turn. |
| Radio Tower | Once each turn, you may roll again. |

"Get" always means from the bank, "take" always from a player; so the source of the coins never depends on the rest of the sentence.

## Ambiguities resolved

- **A1, winning at once.** The rulebook says that a player with all four landmarks wins. The online version lets the others play on; that is its own rule and is not used.
- **A2, who begins.** The rulebook asks who last visited a foreign city. In the sample player 1 begins; the owner decides by the seats.
- **A3, the size of the bank.** The rulebook does not say what happens when the coins run out. The coins are only a means of counting, so the bank is endless.
- **A4, a landmark built this turn.** The rulebook: its effect is active now. The online summary: from the next turn on. The rulebook wins. In practice only the Amusement Park could differ, and there the roll came before it was built: see A5.
- **A5, doubles.** The rulebook limits nothing: doubles in the further turn give yet another turn. The online summary allows only one. The rulebook wins. The Amusement Park must stand when the doubles are rolled; building it later in the same turn gives no further turn, because the card speaks of what you rolled.
- **A6, roll again and doubles.** With a second roll (3.3) only the second counts, also for doubles.
- **A7, Business Center.** The rulebook's text has no "may"; the sheet says "you may". The rulebook wins: the exchange is forced when both players have a card for it. It never hurts much, because the player chooses both cards and may exchange two of the same kind.
- **A8, TV Station.** The player chooses freely, also someone without coins. The online version chooses by itself when only one player has coins; not used.
- **A9, several purple cards on a 6.** The order between them is not given. The player whose turn it is decides, as the engine does for equal effects.
- **A10, order of blue and green.** They share one step and all get coins from an endless bank, so their order makes no difference and nobody is asked.
- **A11, Shopping Mall and cards that count.** The 1 more is per card that works, not per counted card. No factory or market has the symbol bread or cup, so it does not matter in the base game.
