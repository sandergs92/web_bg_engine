Task 3.12b: derived values, outcome, readable log and seat count, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 5 and 6; design_doc.md "User interface", "Game log", "Core rules" (derived values are shown in the interface); apps/editor/src/PlayMode.tsx, EditorWorkspace.tsx, playSession.ts, playMoves.ts; their tests.

CHANGE ONLY: apps/editor/src/PlayMode.tsx, EditorWorkspace.tsx, a new apps/editor/src/eventSentences.ts (move eventSentence there and extend it), project.ts (createDefaultSeats takes a count), styles.css, their tests.

BUILD
- "Game" panel: turn number, current phase name, and the derived values the view contains, by name; per-seat values with the seat's name; seats as display names, components as names. Values that are lists of records, such as the lines of tic-tac-toe, are shown only on expand. Scores and ranking when the view has them. When the game has ended: a clear result line first, with endReason and each seat's result.
- Log sentences for every event type in rule_contract.md section 5, in plain words with names instead of IDs, and with the rule's name when cause.rule is set, for example "Player 1 took the action 5.1 Play a card." and "A card moved from Tavern to Player 2's hand." for a hidden card. Window and effect bookkeeping events are collapsed by default: a checkbox "Show timing windows" shows them; their children move up to the nearest shown ancestor.
- A "Seats" selector in the top bar when project.seatRange exists, from minimum to maximum; changing it starts a new session. Without a seatRange nothing changes.

ACCEPTANCE tests: panel for a running and an ended tic-tac-toe and Regicide game; no hidden value or card name for a seat that may not see it; one sentence test per event type; collapsed windows and re-linked children; seat selector range and new session; the existing Playwright tests pass: run `npm run test:browser` and report it.
- The "Full local log (privileged)" checkbox is OFF by default: with it on, the log shows every hidden card, such as the order of the deck. Keep the checkbox.
- MovePanel, the "Other seats" list and playMoves.ts already have helpers for names (componentLabel in TableCanvas.tsx, moveLabel); share them, do not write a third version. If componentLabel and componentName do the same, merge them.
- The project name is shown twice in Play (top bar and sidebar); keep only the top bar.
