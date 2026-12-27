Task 3.9b: scoring, ranks and results, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 4 (Scoring and ending a game) and 5; packages/engine/src/phases.ts, transaction.ts, derived.ts.

CHANGE ONLY: packages/engine/src/scoring.ts (new), phases.ts, transaction.ts, test/scoring.test.ts (new). Adapt existing tests only where the contract demands it, and report each change.

BUILD scoring.ts
```ts
export function rankSeats(seats: readonly SeatId[], scores: Record<SeatId, number>): { ranking: SeatId[]; ranks: Record<SeatId, number> };
export function updateScores(run: Run): void;
export function finishGame(run: Run, reason: string): never;
```
- Scores: scoring.score per seat in seat order with item {kind:"seat"}; safe integer or throw. Every changed score emits `score.changed` {seatId, previous (null at first), value} with cause.rule {kind:"scoring", id: scoring.sourceId}, then scores, ranking and ranks are stored. Ranks are shared: scores 5,5,3 give 1,1,3.
- updateScores runs at the end of each settle run. score.changed may itself trigger effects; then settle goes on. Without scoring it does nothing.
- score.changed is public only when the score formula cannot depend on hidden information. Until the visibility tracker exists (task 3.10a) emit it hidden-from-all while the game runs and public when the game ends. Put this in one function so the later task can replace it.
- finishGame: final updateScores, results from scoring.result per seat (must be "win", "loss" or "draw") or by the default rule, status, endReason, `game.ended` {reason, ranking, ranks, results}, then throw GameOver. Without scoring: ranking [], ranks {}, results {}.

ACCEPTANCE tests: ranking with ties; cooperative win and cooperative loss both rank everybody 1 and differ in results; default results for a sole winner and for a tie; wrong types roll back; a rule reacting to score.changed; scoring during the game; ending by endGame, end phase and standing rule; replay equality.

ALSO in finishGame: a game can end while timing windows are open. Before game.ended, emit `window.closed` for every window still in state.openWindows, innermost (last) first, with the payload openWindow would have used, and empty the list. finishGame already exists in scoring.ts and takes an optional cause; keep that signature. Add a test: endGame inside a `when` window leaves no open windows, and the log has a window.closed for each window.opened.
