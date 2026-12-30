# Engine benchmarks

- **Game**: sample project name.
- **Seats**: number of seats in the game.
- **apply/s**: `apply` calls per second, with only call time summed.
- **legalMoves/s**: `legalMoves` calls per second, with only call time summed.
- **playouts/s**: complete random `possibleMoves` playouts per second, including initialization.
- **steps/s**: chosen and applied moves per second across `possibleMoves` playouts, excluding initialization; refused moves are retried without replacement.
- **steps/s via legalMoves**: chosen and applied moves per second across `legalMoves` playouts, excluding initialization.
- **1,000 bot iterations (s)**: estimated seconds for 1,000 possible-move playouts from one initialized opening state, capped at 30 moves each; 200 playouts are timed and multiplied by five.
- **average moves per playout**: mean moves made by `possibleMoves` playouts, capped at 1,000.

**Machine:** AMD Ryzen Threadripper 9970X 32-Cores  
**Node:** v24.13.1  
**Date:** 2026-12-30T07:38:48.809Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tic-tac-toe | 2 | 8755.9 | 2361.9 | 1017.762 | 9231.8 | 1827.5 | 0.798 | 7.61 |
| Regicide | 1 | 7199.4 | 1520.3 | 248.492 | 6556.8 | 1321.4 | 2.553 | 16.06 |
| Regicide | 2 | 12317.6 | 2587.6 | 264.936 | 9565.0 | 1953.9 | 2.389 | 21.09 |
| Regicide | 3 | 11175.9 | 3474.7 | 243.965 | 9457.1 | 2066.2 | 2.097 | 23.56 |
| Regicide | 4 | 12896.1 | 3263.7 | 241.396 | 9393.2 | 2208.4 | 2.412 | 23.58 |
| Yacht dice | 1 | 5052.6 | 818.0 | 132.572 | 4463.1 | 821.1 | 6.192 | 28.86 |
| Yacht dice | 2 | 3883.0 | 609.3 | 56.148 | 3479.8 | 652.8 | 8.751 | 57.61 |
| Yacht dice | 3 | 3204.1 | 449.2 | 31.121 | 2814.1 | 534.3 | 10.966 | 86.35 |
| Yacht dice | 4 | 2697.2 | 363.8 | 19.454 | 2301.2 | 442.8 | 13.032 | 114.49 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
| 2026-12-26 | Shared states and events, `possibleMoves`, cached derived values | 7343 | 6003 | 9294 | 9272 | 9250 |
| 2026-12-27 | Regicide gained eight named values for the interface | 7243 | 5417 | 7960 | 7952 | 7891 |
| 2026-12-29 | Playouts skip values no rule reads | 7047 | 5675 | 8745 | 8731 | 8661 |
| 2026-12-30 | Y6 named values calculated once per state | 9029.8 | 6672.1 | 9514.5 | 9375.0 | 9346.2 |

### Yacht dice

| Date | Change | Yacht dice 1 | Yacht dice 2 | Yacht dice 3 | Yacht dice 4 |
| --- | --- | ---: | ---: | ---: | ---: |
| 2026-12-30 | Initial sample benchmark | 229.3 | 230.0 | 226.1 | 214.8 |
| 2026-12-30 | Y6 named values calculated once per state | 4627.3 | 3557.8 | 2854.4 | 2412.9 |

From the second row on, steps are played with `possibleMoves` from an already started game.
