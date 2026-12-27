Task 3.14e: complete Regicide games, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: a sample JSON file may be as long as it needs; keep the test file under about 350 lines. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: example_rulebooks/regicide_rules.md; packages/engine/test/regicideFixtures.ts and the other regicide tests.

CREATE ONLY: packages/engine/test/regicide-games.test.ts. If a rule in regicide.json turns out wrong, fix the JSON and report it. Engine problems: stop and report.

- A driver that plays a whole game through the public API with a seeded choice among legalMoves of whichever seat has any. Prefer moves that are not yields where both exist, so games go on.
- For 1, 2, 3 and 4 seats and several seeds each: the game ends; at every step exactly the expected seat has legal moves and legalMoves is never empty before the end; all 54 cards are always in exactly one zone; no hand is above its maximum; event sequences are contiguous; the final state has status ended, everybody rank 1 and the same result.
- replayGame reproduces state and events exactly, for every one of these games.
- At every step, for every seat: the serialized view and the redacted events never contain the ID of a card in the castle, the tavern or another hand, except cards that seat has seen move there openly. State precisely in the test what counts as seen.
- At least one game that is won: search seeds with a simple greedy choice, or build a late game position with the fixtures.
- Keep the whole file under about 20 seconds; report the time per game and the slowest function if it is slower.
