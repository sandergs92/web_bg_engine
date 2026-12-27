Task 3.13b: the sample loader, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: design_doc.md "User interface"; apps/editor/src/EditorWorkspace.tsx, ProjectEditor.tsx, project.ts, playSession.ts; apps/editor/tsconfig.json; their tests.

CHANGE ONLY: apps/editor/src/samples/index.ts (new), EditorWorkspace.tsx, tsconfig.json (JSON imports if needed), styles.css, tests.

BUILD
- samples/index.ts: `samples: {id, name, load(): Project}[]` with the default project, tic-tac-toe and Regicide; load returns a fresh copy. Nothing in it or in the editor knows anything about a specific game.
- A "Project" selector in the top bar loads a sample: project, its first layout, seats by seatRange (the smallest number that is at least 2, else the minimum), all selections reset, history cleared. Loading over unsaved edits asks for confirmation in the page itself, not with window.confirm.
- An error while loading or starting a project is shown next to the selector and keeps the current project. A project that does not start must never leave a blank page: also when Design edits make initializeGame throw, show the error beside the canvas with the last working table.

ACCEPTANCE tests: each sample loads, starts with every allowed number of seats and offers moves to the acting seat; copies are independent; switching resets selections; the confirmation; an invalid project shows its error and keeps the last table.

NOTES
- The "Seats" selector in the top bar exists already but can only appear with a loaded project that has a seatRange; add a test that renders it for a loaded sample, and one that a changed count starts a new session.
- createDefaultSeats(count) exists in project.ts.
- Put the state transitions (load sample, confirm, change seats, failed start) in pure functions so that they can be tested without a browser.
- The canvas state in Design comes from initializeGame inside useMemo; an exception there currently blanks the page.
