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
- 3.4a effect interpreter: `d95ba5a`
- 3.4b loop effects with prompts: `cfd2063`
- 3.5a windows, triggers, ordering and optional prompts: `f395865`
- 3.5b1 move replacement and cancelling: `d2df34b`
- 3.5b2 after triggers on emitted events: `028a0cc`
- 3.6a1 core action module: `62a3be7`
- 3.6a2 core actions in the move transaction: `689227c`
- 3.6b hasLegalMove with its circularity guard: `3bcc0ac`
- 3.7a modifiers: start, end, expiry: `fdee628`
- 3.7b applying modifier values: `9c1ac34`
- 3.8a standing rules to a fixed point: `51323e6`
- 3.8b commit point and settle run: `0eb11db`
- 3.9a1 entering and leaving phases, endPhase, turns: `3923d2d`
- 3.9a2 phase changes in the settle run, end of game: `d4d1b86`
- 3.9b scoring, tied ranks, results, end of game: `911e0d0`
- 3.9c setup scripts, seat attributes and seat range: `a72c6f8`
- 3.10a1 hidden-read tracking, derived values and outcome in the view: `4646af6`
- 3.10a2 decisions, legal moves and modifiers in the view: `46b1227`
- 3.10b1 movement and shuffle events per viewer: `53636e1`
- 3.10b2 schemas for rule events, derived.changed and rule identity: `596820f`

Then, in this order:

- 3.13a tic-tac-toe as project JSON, played by an engine test: `cbe08bf`
- 3.13p share the immutable project between states (speed): `c4950a0`
- 3.14a Regicide setup: `744ee2f`
- 3.14b Regicide attacks, combos, suit powers, immunity, defeat, Jester: `9047b3c`
- 3.14c Regicide damage, yielding, losing, solo flips and victory levels: `5a55642`
- 3.14d rule tests: folded into 3.14b and 3.14c, each checked by breaking the rule it covers
- 3.14e full Regicide games: replay, invariants and secrecy: `5d22160`
- 3.12a1 Play: offered moves, cells and labels as pure functions: `3b40ff7`
- 3.12a2 Play: clicking moves and answering prompts, following the active seat: `95da136`
- 3.12c Play: a readable table with names, overlap, counts and one copy of per-seat zones: `6acca37`
- 3.12b Play: derived values, outcome, log sentences, seat count: `4b51fc2`
- 3.13b Sample loader, confirmation, failed starts, New game: `63fb9d9`
- 3.13c Browser tests: a full tic-tac-toe game, four Regicide turns, a solo Jester flip: `85cb250`

**Stopped here to report to the user. Do not start step 4 or 5 without their word.**

## On hold: pending authoring redesign

- 3.11a phase and scoring editors
- 3.11b core action and standing rule editors
- 3.11c derived value editor
