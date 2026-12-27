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
**Date:** 2026-12-27T18:24:12.414Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tic-tac-toe | 2 | 8541.4 | 2410.7 | 852.207 | 7242.7 | 1630.0 | 1.034 | 7.61 |
| Regicide | 1 | 6042.8 | 1298.3 | 238.583 | 5417.2 | 1118.1 | 2.969 | 16.06 |
| Regicide | 2 | 12127.5 | 2550.0 | 253.607 | 7959.7 | 1847.4 | 2.744 | 21.17 |
| Regicide | 3 | 11204.1 | 3484.1 | 232.552 | 7952.3 | 1956.2 | 2.528 | 23.56 |
| Regicide | 4 | 13334.1 | 3268.6 | 228.991 | 7891.2 | 2103.3 | 2.848 | 23.53 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
| 2026-12-26 | Shared states and events, `possibleMoves`, cached derived values | 7343 | 6003 | 9294 | 9272 | 9250 |
| 2026-12-27 | Regicide gained eight named values for the interface | 7243 | 5417 | 7960 | 7952 | 7891 |

From the second row on, steps are played with `possibleMoves` from an already started game.
