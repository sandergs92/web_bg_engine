# Build plan — step 3: phases, timing windows and core rules

Read `rule_contract.md` before every task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

## Done

- 3.1 contracts and validation: `1744577` `88e49ff` `8ea967c` `1c201c1` `6badde4` `31b4167`
- 3.2a literals, attributes, zones, seat targets: `e6bb109` `be847b5` `c62a92d`

## Tasks

- 3.2b operators, `if`, `mod`, `turn`, `activeSeat`, `derived` with per-seat and cycles — IN PROGRESS
- 3.2c items with depth, `at`, filter/count/sum/most/ties, eventCount, event/source/answer context
- 3.2d component reads, adjacentZones, cellComponents
- 3.2e finite generated moves
- 3.3 runtime core: run context, emit, prompts, re-run continuation, turnEvents
- 3.4 effect interpreter for all effect nodes
- 3.5 windows, trigger queues, ordering ties, optional prompts, move replacement
- 3.6 core actions, costs, budgets, legalMoves
- 3.7 modifiers: start, end, durations, applied values
- 3.8 standing rules to a fixed point with the iteration cap
- 3.9 phase flow, turns, scoring, ranking, end of game
- 3.10 player view (derived values, legal moves, hidden counts) and event redaction
- 3.11a phase and scoring editors
- 3.11b core action and standing rule editors
- 3.11c derived value editor
- 3.12 Play: derived values, ranking, legal moves, prompts
- 3.13a tic-tac-toe as project JSON only, with an engine test that plays it
- 3.13b sample loader in the editor and a browser test of the full game
