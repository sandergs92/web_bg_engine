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
**Date:** 2026-12-30T08:14:02.116Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | goal 3 s | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Tic-tac-toe | 2 | 8738.6 | 2321.3 | 1139.865 | 10621.6 | 1815.6 | 0.681 | met | 7.62 |
| Regicide | 1 | 7094.9 | 1485.8 | 264.613 | 7347.4 | 1290.6 | 2.148 | met | 16.08 |
| Regicide | 2 | 12207.8 | 2570.9 | 293.590 | 11652.8 | 1907.2 | 1.852 | met | 21.14 |
| Regicide | 3 | 11222.9 | 3513.2 | 281.252 | 12117.9 | 2051.5 | 1.598 | met | 23.45 |
| Regicide | 4 | 13306.1 | 3280.0 | 272.442 | 11868.1 | 2177.0 | 1.820 | met | 23.51 |
| Yacht dice | 1 | 6073.9 | 1272.5 | 220.613 | 8322.7 | 1122.4 | 3.180 | missed by 0.2 s | 28.91 |
| Yacht dice | 2 | 4650.2 | 835.8 | 112.980 | 7496.0 | 828.7 | 4.043 | missed by 1.0 s | 57.65 |
| Yacht dice | 3 | 3789.0 | 595.7 | 69.509 | 6620.8 | 661.2 | 4.531 | missed by 1.5 s | 86.36 |
| Yacht dice | 4 | 3048.7 | 426.1 | 47.728 | 5910.5 | 540.7 | 5.282 | missed by 2.3 s | 114.88 |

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

### Where a game misses the goal of 3 s for 1,000 bot iterations

- **Yacht dice** (3.2 to 5.1 s, 30 December): every iteration plays the full 30 moves, against about 21 in Regicide, and every step evaluates the conditions of 13 boxes, which count the dice in several ways. More players cost more, because the scores of all of them are calculated after every step. Largest costs of a 2-player step (129 µs): offering the moves 32 %, the effects of the move 20 %, scores 13 %.
