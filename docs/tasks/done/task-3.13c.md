Task 3.13c: browser tests for both games, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: apps/editor/test-browser/*.ts, playwright.config.ts; apps/editor/src/playMoves.ts, tableGeometry.ts, PlayMode.tsx, samples/index.ts.

CREATE ONLY: apps/editor/test-browser/games.spec.ts and a shared helper file next to it if useful (the existing spec may import from it; do not change what it tests).

TESTS, in real Chromium at 1440 x 900, by clicking what a player clicks, never the debug JSON box
- Tic-tac-toe: load the sample, switch to Play, play a full game to a win by clicking cells, following the active seat; the result line names the winner; the log has readable sentences; screenshot `tic-tac-toe-win.png`. Then Reset and check that a new game starts.
- Regicide with 2 seats: load, switch to Play; play at least four turns with real clicks: a card from the hand, finishing or extending a combo through its prompt, paying damage card by card, and a yield if it is offered. The test decides from the page which moves are offered (or computes the same state with the engine from the same seed and clicks accordingly). After every move the page shows no error. At least once check that the other player's cards are not in the page text. Screenshots `regicide-play.png` and `regicide-prompt.png`.
- Regicide with 1 seat: flipping a Jester is offered as a button and refills the hand.
- No document scrolling in any state.
Run all browser tests with `npm run test:browser` and report the results and the time.

NOTES
- test-browser/samples.spec.ts exists and shows how to load a sample. The page URL is http://127.0.0.1:4173. The first game after loading always has seed 42, so you can compute the same state with the engine (createPlaySession from src/playSession.ts, offeredMoves from src/playMoves.ts) and click what it offers.
- editor.spec.ts has helpers that turn table coordinates into canvas pixels; move them to a shared helper file and import them in both.
- If a click on something the engine offers does not work on the page, that is a bug in the editor: report it precisely, with a small fix if it is under about 30 lines.
- "New game" starts with a random seed; only check that it starts without an error.
