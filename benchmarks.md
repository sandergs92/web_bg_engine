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
**Date:** 2026-12-26T21:33:25.362Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tic-tac-toe | 2 | 8297.1 | 2394.6 | 828.385 | 7030.8 | 1580.1 | 1.038 | 7.62 |
| Regicide | 1 | 6265.4 | 1324.4 | 248.719 | 5570.4 | 1136.2 | 2.769 | 16.05 |
| Regicide | 2 | 13179.7 | 2721.8 | 289.539 | 9114.5 | 2000.0 | 2.435 | 21.16 |
| Regicide | 3 | 12210.9 | 3525.9 | 244.865 | 8367.3 | 2076.7 | 2.381 | 23.53 |
| Regicide | 4 | 14331.4 | 3563.9 | 256.347 | 8933.3 | 2301.7 | 2.530 | 23.64 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
| 2026-12-26 | Shared states and events, `possibleMoves`, cached derived values | 7343 | 6003 | 9294 | 9272 | 9250 |

From the second row on, steps are played with `possibleMoves` from an already started game.
