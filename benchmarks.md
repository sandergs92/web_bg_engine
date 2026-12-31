# Engine benchmarks

- **Game**: sample project name.
- **Seats**: number of seats in the game.
- **apply/s**: `apply` calls per second, with only call time summed.
- **legalMoves/s**: `legalMoves` calls per second, with only call time summed.
- **playouts/s**: complete random `possibleMoves` playouts per second, including initialization.
- **steps/s**: chosen and applied moves per second across `possibleMoves` playouts, excluding initialization; refused moves are retried without replacement.
- **steps/s via legalMoves**: chosen and applied moves per second across `legalMoves` playouts, excluding initialization.
- **1,000 bot iterations (s)**: estimated seconds for 1,000 possible-move playouts from one initialized opening state, capped at 30 moves each; 200 playouts are timed and multiplied by five.
- **goal 3 s**: whether 1,000 bot iterations take at most 3 seconds. The goal applies to every game; the reasons for a miss stand under History.
- **1,000 full games (s)**: seconds for 1,000 random games from the opening to their end, without setup. The 30-move figure only means something where a game has a score before its end; without one, such as Hex, this is what 1,000 iterations cost at the start of a game, and less later on.
- **average moves per playout**: mean moves made by `possibleMoves` playouts, capped at 1,000.

**Machine:** AMD Ryzen Threadripper 9970X 32-Cores  
**Node:** v24.13.1  
**Date:** 2026-12-31T23:40:20.068Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | goal 3 s | 1,000 full games (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Tic-tac-toe | 2 | 13420.6 | 3377.3 | 1556.217 | 15611.0 | 2603.5 | 0.456 | met | 0.5 | 7.62 |
| Regicide | 1 | 6993.9 | 1488.5 | 263.871 | 7145.5 | 1295.8 | 2.212 | met | 2.2 | 16.08 |
| Regicide | 2 | 12539.4 | 2642.2 | 294.993 | 11535.1 | 1895.4 | 1.882 | met | 1.8 | 21.15 |
| Regicide | 3 | 10793.5 | 3483.3 | 271.932 | 11322.3 | 1995.7 | 1.705 | met | 2.1 | 23.46 |
| Regicide | 4 | 12941.3 | 3235.6 | 271.512 | 11425.3 | 2147.3 | 1.938 | met | 2.1 | 23.47 |
| Yacht dice | 1 | 7434.1 | 1493.7 | 256.796 | 9822.2 | 1363.7 | 2.754 | met | 2.9 | 28.91 |
| Yacht dice | 2 | 5314.6 | 985.8 | 126.416 | 8473.6 | 959.1 | 3.572 | missed by 0.6 s | 6.8 | 57.67 |
| Yacht dice | 3 | 4368.7 | 697.0 | 81.566 | 7816.3 | 770.5 | 3.938 | missed by 0.9 s | 11.1 | 86.44 |
| Yacht dice | 4 | 3509.2 | 535.2 | 56.302 | 7004.5 | 616.6 | 4.453 | missed by 1.5 s | 16.4 | 114.96 |
| Dice town | 2 | 3498.1 | 843.6 | 21.200 | 4230.4 | 497.6 | 6.357 | missed by 3.4 s | 44.7 | 189.08 |
| Dice town | 3 | 3250.7 | 1090.8 | 16.975 | 3816.8 | 455.4 | 6.625 | missed by 3.6 s | 56.2 | 214.55 |
| Dice town | 4 | 2743.0 | 573.1 | 13.464 | 3374.8 | 427.0 | 7.564 | missed by 4.6 s | 71.3 | 240.78 |
| Hex 7x7 | 2 | 4544.7 | 144.0 | 131.511 | 6106.2 | 152.9 | 4.305 | missed by 1.3 s | 6.9 | 42.28 |
| Hex 11x11 | 2 | 2658.6 | 25.3 | 25.835 | 2894.2 | 33.2 | 8.550 | missed by 5.6 s | 37.6 | 108.69 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
| 2026-12-26 | Shared states and events, `possibleMoves`, cached derived values | 7343 | 6003 | 9294 | 9272 | 9250 |
| 2026-12-27 | Regicide gained eight named values for the interface | 7243 | 5417 | 7960 | 7952 | 7891 |
| 2026-12-29 | Playouts skip values no rule reads | 7047 | 5675 | 8745 | 8731 | 8661 |
| 2026-12-30 | Y6 named values calculated once per state | 9029.8 | 6672.1 | 9514.5 | 9375.0 | 9346.2 |
| 2026-12-30 | Playouts report only changes a rule can notice; a move is matched with the values of its state | 10610.5 | 7533.0 | 11698.4 | 11695.4 | 11927.7 |

### Yacht dice

| Date | Change | Yacht dice 1 | Yacht dice 2 | Yacht dice 3 | Yacht dice 4 |
| --- | --- | ---: | ---: | ---: | ---: |
| 2026-12-30 | Initial sample benchmark | 229.3 | 230.0 | 226.1 | 214.8 |
| 2026-12-30 | Y6 named values calculated once per state | 4627.3 | 3557.8 | 2854.4 | 2412.9 |
| 2026-12-30 | Playouts report only changes a rule can notice; a move is matched with the values of its state | 8566.9 | 7681.1 | 6873.5 | 6116.4 |

From the second row on, steps are played with `possibleMoves` from an already started game.

### Boards with many cells (30 December)

Pieces are indexed by ID and by cell once a state has been asked often, offered moves are kept with a finished state, the shape of a board is worked out once, and lookups create no lists. The last row numbers are from the Hex sample.

| Game | Steps/s before | Steps/s after | 1,000 bot iterations before (s) | After (s) |
| --- | ---: | ---: | ---: | ---: |
| Tic-tac-toe 2 | 11624 | 15979 | 0.6 | 0.4 |
| Regicide 1 | 7993 | 6391 | 2.0 | 2.6 |
| Regicide 2 | 12371 | 11101 | 1.7 | 1.9 |
| Yacht dice 1 | 9145 | 9912 | 3.0 | 2.8 |
| Yacht dice 2 | 7990 | 8819 | 3.9 | 3.5 |
| Yacht dice 4 | 6374 | 7012 | 4.8 | 4.4 |
| Hex 7x7 | 1521 | 6066 | 14.3 | 4.2 |
| Hex 11x11 | 173 | 2763 | 53.7 | 8.5 |

### Where a game misses the goal of 3 s for 1,000 bot iterations

- **Yacht dice, 2 to 4 players** (3.5 to 4.4 s): every iteration plays the full 30 moves, against about 21 in Regicide, and every step evaluates the conditions of 13 boxes, which count the dice in several ways. More players cost more, because the scores of all of them are calculated after every step.
- **Dice town, 2 to 4 players** (6.4 to 7.6 s, 1 January): in every income step up to 100 cards are asked whether they react to the roll, each with its own condition, and the cards that do are paid one after the other, each with its own events. Offering the moves asks for every pile of the market and every landmark whether it can be paid. A real game is long, about 190 to 240 moves in random play.
- **Hex 7x7** (4.2 s) **and 11x11** (8.5 s): every iteration plays the full 30 moves. After each counter the rules look for a winning chain among all counters of that colour, and each turn offers a move for every empty cell, up to 121. Both grow with the size of the board. Looking only at the group the new counter joins would help most; that needs values that are carried on from one state to the next, which is a larger step for the engine and is left to the bots (step 6) to decide.
