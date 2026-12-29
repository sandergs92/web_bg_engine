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
**Date:** 2026-12-29T11:16:57.777Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tic-tac-toe | 2 | 8404.1 | 2391.5 | 810.655 | 7047.3 | 1591.3 | 1.027 | 7.62 |
| Regicide | 1 | 5968.8 | 1285.2 | 229.105 | 5675.4 | 1103.6 | 2.826 | 16.07 |
| Regicide | 2 | 11903.4 | 2535.2 | 250.288 | 8744.7 | 1817.2 | 2.465 | 21.17 |
| Regicide | 3 | 10916.5 | 3417.6 | 230.441 | 8731.0 | 1919.0 | 2.246 | 23.58 |
| Regicide | 4 | 13130.5 | 3217.8 | 226.889 | 8660.7 | 2067.0 | 2.578 | 23.55 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
| 2026-12-26 | Shared states and events, `possibleMoves`, cached derived values | 7343 | 6003 | 9294 | 9272 | 9250 |
| 2026-12-27 | Regicide gained eight named values for the interface | 7243 | 5417 | 7960 | 7952 | 7891 |
| 2026-12-29 | Playouts skip values no rule reads | 7047 | 5675 | 8745 | 8731 | 8661 |

From the second row on, steps are played with `possibleMoves` from an already started game.
