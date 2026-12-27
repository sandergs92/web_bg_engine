Task 3.9a2: phase changes in the settle run and the end of a game, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 4 (Order, Phase flow); runtime_design.md; packages/engine/src/transaction.ts (settleBody), phases.ts, effects.ts, runtime.ts (GameOver).

CHANGE ONLY: packages/engine/src/transaction.ts, phases.ts, effects.ts, scoring.ts (new, only finishGame), test/phase-flow.test.ts (new). Adapt existing tests only where the contract demands it, and report each change.

BUILD
- settleBody: when standing rules, modifiers and event triggers are quiet, findTransition; if there is one, countIteration, enterPhase with its nextPhaseId and endedPhaseId, next round.
- scoring.ts `finishGame(run, reason): never`: status "ended", endReason, clear phaseRequest, emit `game.ended` {reason, ranking: state.ranking ?? []}, throw GameOver. The next task adds scores.
- Entering a phase of kind "end" calls finishGame with scoring.endReason after its windows. The effect endGame calls it with its reason.
- executeRun treats GameOver as the normal end of the run: pendingDecision null, not suspended. When a move run ends the game there is no settle run.
- An ended game has no legal moves and rejects every move.

ACCEPTANCE tests, through apply with a small two-seat project: a full turn cycle with an action, a budget and a next seat set by a phase trigger; automatic phases; a loop of automatic phases hits the cap and the move is rejected; standing rules run before the change; a prompt in a phase window suspends and resumes; end by end phase, by endGame inside a sequence (the rest does not run), and by a standing rule; replay equality for a whole game.
