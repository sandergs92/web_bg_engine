# Hex: rules, restated for implementation

Rules source for the Hex sample. Workers read this file, not the PDF.

- **Source ID:** `hex-rulebook`, kind `rulebook`, title "Hex: rules".
- **Version:** `2017-04-07` (date on the user's PDF, 7 pages; rules on page 2, boards on pages 1 and 2).
- **Citations:** `[p2]` is a PDF page. `[A#]` marks a rule the PDF leaves open; the choice is explained at the end.

## 1. The board

1.1 A slanted board of six-sided cells with as many rows as columns: 7 by 7 for learning, 11 by 11 for the full game. [p1, p2]
1.2 Columns have letters from the left, rows have numbers from the bottom. A1 is the bottom left cell. Every higher row stands half a cell further to the right. [p1, p2]
1.3 Two cells are neighbours when they share an edge. A cell inside the board has six neighbours: two beside it, two above, two below.
1.4 Top and bottom are the red sides, left and right the blue sides. [p1, p2]
1.5 A corner cell belongs to both sides that meet there. [p2] [A1]

## 2. Players and turns

2.1 For two players, each with a colour. [p2]
2.2 The players take turns. Red begins. [p2] [A2]
2.3 On your turn, place one counter of your colour in an empty cell. You may not pass. [p2]
2.4 Counters are never moved or removed, except by the swap. [p2]

## 3. The swap

3.1 On their first turn, the second player may swap instead of placing a counter. [p2]
3.2 Swapping replaces the first player's counter by one of the second player's, in the same cell. The first player's counter goes back to their supply. [p2] [A3]
3.3 That was the second player's turn. The first player goes on by placing a counter. [A4]
3.4 The swap can be left out for the first games. It is a setting, on by default. [p2]

## 4. Winning

4.1 Red wins with an unbroken chain of neighbouring red counters from the top side to the bottom side, blue with one of blue counters from the left side to the right side. [p2]
4.2 The game ends as soon as such a chain exists. [p2]
4.3 A draw cannot happen: on a full board exactly one player has a chain. This is a known property of the game, not a rule to check.

## Ambiguities resolved

- **A1, corner cells.** The PDF says the four corners belong to both adjacent sides. So a counter in a corner counts for whichever side its owner needs. It changes nothing for the other colour, which cannot use the counter. By counting rows and columns this follows by itself: A1 is in the bottom row and in the first column.
- **A2, who begins.** The PDF only says that the players choose a colour and take turns. The sample lets player 1 have red and begin. With the swap rule the order matters little.
- **A3, what the swap does.** Three readings are known. (a) The counter in the cell changes its owner's colour and stays in that cell. (b) The second player's counter is put in the mirrored cell, so that it is worth exactly as much for them as the first one was for its owner. (c) The players exchange their colours and sides, and the counter stays. The PDF says the second player swaps "their piece with that placed by the first player", which describes two counters changing places: reading (a). Its purpose, to make the first player avoid a very strong first cell, is served as well, because cells near the middle are strong for both colours. Readings (b) and (c) are fairer in theory; a designer can have (b) by changing the cell in one effect.
- **A4, after the swap.** The PDF does not say who goes on. The swap takes the place of the second player's move, so it is the first player's turn. They cannot swap back, because the swap belongs to the second player's first move only.
