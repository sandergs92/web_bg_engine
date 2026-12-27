Task 3.9c: starting a game with setup scripts, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 2 (Setup, seats, scoring and limits), 4 (Starting a game, Prompts and resuming); runtime_design.md; packages/engine/src/state.ts (initializeGame), transaction.ts, phases.ts, effects.ts, replay.ts; test/phases-schema.test.ts and state.test.ts.

CHANGE ONLY: packages/engine/src/state.ts, transaction.ts, test/setup.test.ts (new), and phases-schema.test.ts where the contract demands it. Report each changed expectation.

BUILD
- initializeGame: check seatRange against the number of seats (error names both). Give each seat the seatAttributes it lacks (compare by definitionId; instance ID = definition ID; a supplied value must have the defined type). Then create the state as now.
- When the project uses the rule runtime or the layout has setup steps: `runSetup(state, layoutId)` in transaction.ts, a run of stage "setup" with move null. setupBody: each step runs its template with parameters = template defaults overridden by the step's, cause.rule {kind:"setupStep", id: step.id}, effectId = template ID; then enterPhase(root) if there are phases; then the settle rounds. No commit between them. nextMoveSequence is not advanced by setup itself.
- Prompts in setup suspend: initializeGame returns the state with the pending decision and the events so far. Answers go through apply. A required decline is a rejected answer.
- Any other error in setup makes initializeGame throw. The game may end during setup.
- The events of initializeGame are game.initialized followed by the setup events. Projects without rules and setup steps return exactly what they return now.
- replayGame keeps working with prompts in setup: its moves include the answers.

ACCEPTANCE tests: shuffle and deal by player count with count(seats) for 1 to 4 seats; step parameters; prompts to two seats in setup and a replay through replayGame; seatRange; seat attribute defaults and supplied values; root phase entered with its first child; error in a step throws; first turn is 1; same seed gives the same deal, another seed another one.

NOTE on code as it is now: settleBody in transaction.ts already does standing rules, modifiers, triggers, phase changes and scores; reuse it for setup after entering the root phase. GameOver is handled by executeRun. The mover-less stage "setup" must be registered in bodyForStage, so that answers in setup re-run the setup body; after an answered setup completes there is no separate settle run.
