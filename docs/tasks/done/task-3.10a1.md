Task 3.10a1: hidden-read tracking and derived values in the view, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 5 (What each viewer sees) and 6; packages/engine/src/derived.ts, view.ts, scoring.ts; test/view.test.ts.

CHANGE ONLY: packages/engine/src/derived.ts, view.ts, scoring.ts, types.ts, test/view-derived.test.ts (new). Existing view tests stay unchanged unless the contract demands it; report each change.

BUILD
- ExpressionContext gets optional `onZoneRead?: (zoneId: EntityId) => void`, also passed into nested derived values, `by` clauses and hasLegalMove. Every expression that reads which components are in a zone, or anything about a component (attribute, state, owner, definition, traits, cell, zone, role), reports the concrete zone the component is in. Only the NUMBER of components is public: zoneCount, and count directly over `components`, do not report.
- viewFor adds derivedValues: shared values by ID, per-seat values as `${id}::${seatId}` for every seat. A value that read a zone the player cannot see, or that throws, is left out.
- viewFor adds ranking, ranks, results, endReason, status, and `hiddenZones: Array<{zoneId, definitionId, seatId, count}>` for zones the player cannot see. No component IDs there.
- scoring.ts: score.changed is public when evaluating the scores read only public zones, otherwise hidden-from-all until the game ends.

ACCEPTANCE tests: a hand total is there for the owner only; a hand count for everyone; nested derived values; item and `by` reads; a value that throws; per-seat keys; hidden counts; score visibility; end of game fields; nothing shares references with the state.
