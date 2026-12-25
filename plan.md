# Build plan — step 3: phases, timing windows and core rules

Read `rule_contract.md` before every task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

## Done

- 3.1 contracts and validation: `1744577` `88e49ff` `8ea967c` `1c201c1` `6badde4` `31b4167`
- 3.2a literals, attributes, zones, seat targets: `e6bb109` `be847b5` `c62a92d`

## Tasks

- 3.2b operators and derived values: `c5cc3f2`
- 3.2c items, queries and context: `2d328af`
- 3.2d component reads, cells and adjacency: `ca9728b`
- 3.2e generated moves: `17dc3b8`
- 3.3a contract types and validation: `00feb22`
- 3.3b runtime core for moves: `1129370`
- 3.3c prompts, answers and re-run: `a7fc78d`
- 3.4a (IN PROGRESS) effect interpreter: moves with top/bottom, attributes, shuffle, if, sequence, template, endGame; `cause.rule`
- 3.4b loops with the iteration cap and prompts inside loops
- 3.5a windows, trigger collection, ordering ties, optional prompts
- 3.5b move replacement and `after` triggers on emitted events
- 3.6a core actions: matching, conditions, costs, budgets, legalMoves
- 3.6b `hasLegalMove` with its circularity guard
- 3.7 modifiers: start, end, durations, applied values
- 3.8 standing rules to a fixed point with the iteration cap
- 3.9a phase flow, `endPhase`, turns and settle runs
- 3.9b scoring, tied ranks, results, end of game
- 3.9c setup scripts, seat attributes and seat range in initializeGame
- 3.10a player view: derived values, legal moves, hidden counts, outcome
- 3.10b event redaction per viewer, new event types, `derived.changed`, and a test that every rule-caused event names its rule

Then, in this order:

- 3.13a tic-tac-toe as project JSON only, with an engine test that plays it
- 3.14a Regicide JSON: components, zones, layout, setup script, attributes; test that the first enemy is a Jack
- 3.14b Regicide JSON: play, combos, suit powers, immunity, enemy defeat, Jester
- 3.14c Regicide JSON: damage, yielding, losing, solo flips, victory levels
- 3.14d Regicide rule tests, one group per rule section
- 3.14e Regicide full seeded games for 1 to 4 seats: exact replay and hidden hands and decks
- 3.12a Play: legal moves on the canvas including grid cells, prompts as buttons
- 3.12b Play: derived values, ranking, outcome, log sentences, seat count
- 3.13b sample loader in the editor with both games
- 3.13c browser tests: a full tic-tac-toe game and several Regicide turns

**Stop after 3.13c and report to the user. Do not start step 4 or 5.**

## On hold: pending authoring redesign

- 3.11a phase and scoring editors
- 3.11b core action and standing rule editors
- 3.11c derived value editor
