# Build plan — Parts A to E

The user lifted the stop after step 3 on 26 December. Read `rule_contract.md` before every engine task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

Steps 1 to 3 are done, except the rule editors 3.11a to 3.11c, which Part E replaces. Their commits are in `history.md`.

## Part A: finish step 3 — current

- A1a heuristic Regicide player as a test helper, pinned 2-seat games
- A1b engine tests that replay the pinned games from the deal to the result
- A2a `npm run bench`, writes `benchmarks.md`
- A2b1 events are shared, not copied
- A2b2 states share unchanged parts instead of deep copies
- A2b3 `possibleMoves`; legality checks without extra scratch copies
- A2b4 derived values evaluated once per state, cheaper hot paths
- A2b5 (user) guard: freeze everything the engine returns in tests and development builds
- A1d solo win for the pinned games: a general rollout player, Regicide heuristics separate (user)
- A1c Play starts from a given seed; a browser test plays a pinned 2-seat game to its end

## Later parts

- Part B: rebuild the interface to `ui_design.md` (still to be written). **Stop for the user** after the shell, Regicide Play and tic-tac-toe Play.
- Part C: The King is Dead, second edition, as project JSON.
- Part D: second paper test, then update `design_doc.md` (orchestrator only).
- Part E: the rule editors from `authoring_design.md`. **Stop for the user** once tic-tac-toe is authored in the editor.
