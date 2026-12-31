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
- **average moves per playout**: mean moves made by `possibleMoves` playouts, capped at 1,000.

**Machine:** AMD Ryzen Threadripper 9970X 32-Cores  
**Node:** v24.13.1  
**Date:** 2026-12-31T01:26:47.237Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | goal 3 s | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Tic-tac-toe | 2 | 14028.6 | 3456.0 | 1555.585 | 15829.8 | 2582.1 | 0.448 | met | 7.62 |
| Regicide | 1 | 7130.7 | 1489.9 | 267.910 | 7365.4 | 1313.9 | 2.209 | met | 16.06 |
| Regicide | 2 | 12669.8 | 2683.4 | 293.699 | 11570.7 | 1939.4 | 1.862 | met | 21.14 |
| Regicide | 3 | 11198.9 | 3553.6 | 269.202 | 11244.0 | 2008.2 | 1.687 | met | 23.43 |
| Regicide | 4 | 13514.7 | 3303.6 | 275.055 | 11712.4 | 2171.7 | 2.010 | met | 23.55 |
| Yacht dice | 1 | 7601.9 | 1525.7 | 254.901 | 9938.0 | 1398.9 | 2.787 | met | 28.91 |
| Yacht dice | 2 | 5338.1 | 988.7 | 130.144 | 8777.0 | 972.5 | 3.520 | missed by 0.5 s | 57.67 |
| Yacht dice | 3 | 4281.2 | 674.4 | 80.789 | 7757.9 | 749.1 | 3.979 | missed by 1.0 s | 86.42 |
| Yacht dice | 4 | 3481.1 | 526.8 | 55.402 | 6910.1 | 615.0 | 4.475 | missed by 1.5 s | 114.96 |
| Hex 7x7 | 2 | 4483.0 | 142.8 | 129.756 | 6065.9 | 150.8 | 4.243 | missed by 1.2 s | 42.59 |
| Hex 11x11 | 2 | 2600.8 | 25.1 | 24.669 | 2762.5 | 29.4 | 8.484 | missed by 5.5 s | 108.72 |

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
- **Hex 7x7** (4.2 s) **and 11x11** (8.5 s): every iteration plays the full 30 moves. After each counter the rules look for a winning chain among all counters of that colour, and each turn offers a move for every empty cell, up to 121. Both grow with the size of the board. Looking only at the group the new counter joins would help most; that needs values that are carried on from one state to the next, which is a larger step for the engine and is left to the bots (step 6) to decide.
