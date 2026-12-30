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
**Date:** 2026-12-30T03:43:30.471Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tic-tac-toe | 2 | 7872.9 | 2242.6 | 779.612 | 6763.6 | 1514.9 | 1.105 | 7.63 |
| Regicide | 1 | 4955.0 | 1074.5 | 200.653 | 4823.7 | 925.2 | 3.381 | 16.12 |
| Regicide | 2 | 10608.4 | 2213.9 | 224.882 | 7680.3 | 1570.0 | 2.863 | 21.23 |
| Regicide | 3 | 9524.4 | 2970.1 | 206.766 | 7666.7 | 1699.6 | 2.620 | 23.62 |
| Regicide | 4 | 11516.6 | 2830.9 | 205.458 | 7671.6 | 1820.9 | 2.956 | 23.45 |
| Yacht dice | 1 | 382.3 | 51.8 | 7.836 | 229.3 | 54.8 | 121.748 | 28.96 |
| Yacht dice | 2 | 354.6 | 45.4 | 3.994 | 230.0 | 56.4 | 175.278 | 57.25 |
| Yacht dice | 3 | 319.5 | 38.1 | 2.622 | 226.1 | 55.5 | 188.646 | 85.88 |
| Yacht dice | 4 | 292.1 | 34.4 | 1.856 | 214.8 | 52.1 | 201.951 | 115.33 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
| 2026-12-26 | Shared states and events, `possibleMoves`, cached derived values | 7343 | 6003 | 9294 | 9272 | 9250 |
| 2026-12-27 | Regicide gained eight named values for the interface | 7243 | 5417 | 7960 | 7952 | 7891 |
| 2026-12-29 | Playouts skip values no rule reads | 7047 | 5675 | 8745 | 8731 | 8661 |

### Yacht dice

| Date | Change | Yacht dice 1 | Yacht dice 2 | Yacht dice 3 | Yacht dice 4 |
| --- | --- | ---: | ---: | ---: | ---: |
| 2026-12-30 | Initial sample benchmark | 229.3 | 230.0 | 226.1 | 214.8 |

From the second row on, steps are played with `possibleMoves` from an already started game.
