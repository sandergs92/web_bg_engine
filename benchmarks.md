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
**Date:** 2026-12-31T09:26:35.959Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | goal 3 s | 1,000 full games (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Tic-tac-toe | 2 | 13658.9 | 3400.1 | 1565.866 | 15790.5 | 2564.0 | 0.453 | met | 0.5 | 7.62 |
| Regicide | 1 | 7022.2 | 1495.6 | 265.774 | 7260.5 | 1291.6 | 2.191 | met | 2.2 | 16.08 |
| Regicide | 2 | 12445.2 | 2649.2 | 292.805 | 11580.7 | 1881.5 | 1.868 | met | 1.8 | 21.14 |
| Regicide | 3 | 11083.8 | 3541.5 | 272.118 | 11411.7 | 1975.2 | 1.675 | met | 2.1 | 23.46 |
| Regicide | 4 | 13423.1 | 3246.4 | 270.668 | 11521.0 | 2159.0 | 1.926 | met | 2.0 | 23.49 |
| Yacht dice | 1 | 7621.5 | 1554.3 | 258.258 | 9913.8 | 1382.2 | 2.756 | met | 2.9 | 28.91 |
| Yacht dice | 2 | 5326.3 | 961.8 | 121.662 | 8166.2 | 937.5 | 3.795 | missed by 0.8 s | 7.1 | 57.65 |
| Yacht dice | 3 | 4313.3 | 683.2 | 79.373 | 7605.0 | 735.4 | 4.038 | missed by 1.0 s | 11.4 | 86.42 |
| Yacht dice | 4 | 3410.0 | 520.9 | 55.199 | 6866.3 | 601.4 | 4.584 | missed by 1.6 s | 16.7 | 114.95 |
| Hex 7x7 | 2 | 4440.2 | 140.4 | 129.165 | 6054.4 | 152.1 | 4.380 | missed by 1.4 s | 7.0 | 42.61 |
| Hex 11x11 | 2 | 2639.4 | 25.4 | 24.898 | 2790.1 | 29.5 | 8.379 | missed by 5.4 s | 39.0 | 108.72 |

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
