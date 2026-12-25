# Build plan — step 3: phases, timing windows and core rules

Read `rule_contract.md` before every task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

## Done

- 3.1 contracts and validation: `1744577` `88e49ff` `8ea967c` `1c201c1` `6badde4` `31b4167`
- 3.2a literals, attributes, zones, seat targets: `e6bb109` `be847b5` `c62a92d`

## Tasks

- 3.2b operators, `if`, `mod`, `turn`, `activeSeat`, `derived` with per-seat and cycles — IN REVIEW
- 3.2c items with depth, `at`, filter/count/sum with `by`/most/ties, eventCount, event/source/answer/parameter context
- 3.2d component reads, adjacentZones, cellComponents
- 3.2e finite generated moves
- 3.3a contract types and validation: loops, `template`, position and cell Expressions, prompt `then`, costEffect, seatAttributes, seatRange, scoring result, continuation
- 3.3b runtime core: run context, emit, turnEvents, primitive moves, commit
- 3.3c prompts: suspend, answers, decline, re-run
- 3.4a effect interpreter: moves, attributes, shuffle, if, sequence, template, endGame
- 3.4b loops with the iteration cap and prompts inside loops
- 3.5 windows, trigger queues, ordering ties, optional prompts, move replacement
- 3.6 core actions, costs, budgets, legalMoves
- 3.7 modifiers: start, end, durations, applied values
- 3.8 standing rules to a fixed point with the iteration cap
- 3.9a phase flow, turns and settle runs
- 3.9b scoring, tied ranks, results, end of game
- 3.9c setup scripts, seat attributes and seat range in initializeGame
- 3.10a player view: derived values, legal moves, hidden counts, outcome
- 3.10b event redaction per viewer and new event types
- 3.11a phase and scoring editors
- 3.11b core action and standing rule editors
- 3.11c derived value editor
- 3.12a Play: legal moves on the canvas including grid cells, prompts as buttons
- 3.12b Play: derived values, ranking, outcome, log sentences, seat count
- 3.13a tic-tac-toe as project JSON only, with an engine test that plays it
- 3.13b sample loader in the editor and a browser test of the full game
- 3.14a Regicide JSON: components, zones, layout, setup script, attributes
- 3.14b Regicide JSON: play, combos, suit powers, immunity, enemy defeat, Jester
- 3.14c Regicide JSON: damage, yielding, losing, solo flips, victory levels
- 3.14d Regicide rule tests, one group per rule section
- 3.14e Regicide full seeded games for 1 to 4 seats: exact replay and hidden hands and decks
- 3.14f Regicide in the sample loader and a browser test of several turns
