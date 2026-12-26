# Engine benchmarks

- **Game**: sample project name.
- **Seats**: number of seats in the game.
- **apply/s**: `apply` calls per second, with only call time summed.
- **legalMoves/s**: `legalMoves` calls per second, with only call time summed.
- **playouts/s**: complete random playouts per second, including initialization.
- **steps/s**: chosen and applied moves per second across those playouts.
- **average moves per playout**: mean moves made, with playouts capped at 1,000.

**Machine:** AMD Ryzen Threadripper 9970X 32-Cores  
**Node:** v24.13.1  
**Date:** 2026-12-26T18:34:09.057Z

| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | average moves per playout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tic-tac-toe | 2 | 1369.7 | 333.0 | 29.874 | 224.1 | 7.50 |
| Regicide | 1 | 155.7 | 32.2 | 1.730 | 34.6 | 20.00 |
| Regicide | 2 | 461.4 | 89.4 | 2.081 | 62.4 | 30.00 |
| Regicide | 3 | 425.2 | 122.2 | 4.974 | 84.6 | 17.00 |
| Regicide | 4 | 497.4 | 115.5 | 3.459 | 88.2 | 25.50 |

## History

Move steps per second. Before any speed work:

| Date | Change | Tic-tac-toe 2 | Regicide 1 | Regicide 2 | Regicide 3 | Regicide 4 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2026-12-26 | Baseline (`a335fcf`) | 253 | 36 | 71 | 73 | 85 |
