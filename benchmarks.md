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
**Date:** 2026-12-26T20:28:11.341Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tic-tac-toe | 2 | 8494.5 | 2426.1 | 866.508 | 7343.1 | 1635.5 | 1.009 | 7.61 |
| Regicide | 1 | 6328.2 | 1377.6 | 266.962 | 6003.4 | 1201.5 | 2.729 | 16.07 |
| Regicide | 2 | 13406.8 | 2779.7 | 294.371 | 9293.7 | 2061.7 | 2.374 | 21.14 |
| Regicide | 3 | 12471.2 | 3797.8 | 269.755 | 9272.4 | 2182.5 | 2.159 | 23.43 |
| Regicide | 4 | 14892.3 | 3633.1 | 265.282 | 9249.7 | 2352.7 | 2.442 | 23.51 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
| 2026-12-26 | Shared states and events, `possibleMoves`, cached derived values | 7343 | 6003 | 9294 | 9272 | 9250 |

From the second row on, steps are played with `possibleMoves` from an already started game.
