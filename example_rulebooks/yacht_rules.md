# Yacht dice: rules, restated for implementation

Rules source for the sample "Yacht dice". Workers read this file, not the PDF. The trademarked name of the game, its texts and its artwork are not used anywhere in the repository or the app.

- **Source ID:** `yacht-rulebook`, kind `rulebook`, title "Yacht dice: rules".
- **Version:** `2016-12-02` (creation date of the user's PDF, product number C2406, 2 pages).
- **Citations:** `[p1]` is a PDF page. `[A#]` marks a rule the PDF leaves open; the choice is explained under "Ambiguities resolved".

## 1. Goal, players and order

1.1 Players roll five dice and fill the boxes of their score card. The highest grand total after 13 rounds wins. [p1]
1.2 For 1 to 4 players. [A1]
1.3 To start, everyone rolls one die. The highest begins; the others follow clockwise. [p1] [A2]
1.4 Everyone takes 13 turns, one box per turn. [p1, p2]

## 2. A turn

2.1 Roll all five dice. [p2]
2.2 You may roll again up to two more times, so three rolls at most. [p2]
2.3 Before each further roll, keep the dice you like and roll the rest. You may keep none. [p2]
2.4 Dice you kept earlier may be rolled again later. [p2] [A3]
2.5 After any roll you may stop and fill a box. After the third roll you must. [p2]
2.6 Fill exactly one empty box of your own card each turn, whichever you like. A filled box is never changed. [p2]
2.7 When the dice do not fit the box you choose, it scores 0. [p2]

## 3. Upper section

3.1 Six boxes: Ones, Twos, Threes, Fours, Fives, Sixes. Each scores the sum of the dice with that number; one die is enough. [p2]
3.2 With 63 points or more in the six boxes you get a bonus of 35. [p1, p2]

## 4. Lower section

| Rule | Box | Needs | Scores |
| --- | --- | --- | --- |
| 4.1 | Three of a kind | at least three equal dice | sum of all five dice |
| 4.2 | Four of a kind | at least four equal dice | sum of all five dice |
| 4.3 | Full house | three equal dice and two other equal dice [A4] | 25 |
| 4.4 | Small straight | four numbers in a row | 30 |
| 4.5 | Large straight | five numbers in a row | 40 |
| 4.6 | Five of a kind | five equal dice | 50 |
| 4.7 | Chance | nothing | sum of all five dice |

4.8 A large straight also counts as a small one. The fifth die of a small straight may be anything. [p2]

## 5. A further five of a kind

5.1 It applies when you roll five equal dice and your box Five of a kind is already filled. [p1]
5.2 If that box holds 50, you get 100 points extra, every time. If it holds 0, you get nothing extra. [p1]
5.3 In both cases you still fill one empty box, in this order: [p1] [A5]
  a. The upper box of that number, with the sum of the dice.
  b. If it is full: Three of a kind or Four of a kind, with the sum of the dice.
  c. If those are full as well: Full house (25), Small straight (30), Large straight (40) or Chance (sum), as if the dice fitted.
  d. If only other upper boxes are empty: one of them, with 0. [A6]

## 6. End

6.1 The game ends when every box of every player is filled. [p1]
6.2 The grand total is the upper section with its bonus, the lower section and the extra points of 5.2. [p1]
6.3 The highest grand total wins. Equal totals share the place. [p1] [A7]

## Ambiguities resolved

- **A1, number of players.** The box says two or more; its card has six columns. One player is allowed as well, because playing for a high score changes no rule. Four is the most the table shows well.
- **A2, equal rolls for the start.** The PDF does not say what happens. The tied players roll again, until one is highest. This is the usual custom and gives everyone the same chance.
- **A3, rolling kept dice again.** The PDF says so for the third roll only. For the second roll nothing was kept before, so the rule is the same for both.
- **A4, five equal dice as a full house.** The PDF asks for three of a kind and a pair, and speaks of "using" five equal dice for other boxes only under the bonus rule. So five equal dice are no full house while the box Five of a kind is still empty.
- **A5, choice or order.** The PDF lists the boxes "as follows" with "if that box is full" between them. This is an order, not a free choice. Between Three and Four of a kind the player chooses, and only when both are full does step c open.
- **A6, no box left in steps a to c.** Then only upper boxes of other numbers can be empty. By rule 2.7 the player enters 0 in one of them.
- **A7, a tie.** Not covered. Without a rule to break it, the players share the place.
