Task 3.10a2: decisions, legal moves and modifiers in the view, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 6; packages/engine/src/view.ts, legal.ts; test/view.test.ts, view-derived.test.ts.

CHANGE ONLY: packages/engine/src/view.ts, test/view-rules.test.ts (new). Existing view tests stay unchanged unless the contract demands it; report each change.

BUILD in viewFor
- legalMoves(state, player).
- pendingDecision for the prompted seat only, always without `continuation`. Every seat gets `waitingFor?: SeatId` (add to PlayerView) with the prompted seat while a decision is pending.
- modifiers whose source component is visible, or that have no visible zone dependence because their source zone is public, and whose component or zone scope is visible.
- openWindows without queuedEffects.

ACCEPTANCE tests: continuation and originalState appear nowhere in the serialized view, also for the prompted seat; a hidden component's ID appears nowhere in another seat's serialized view during a small game with hands, a hidden deck, prompts and modifiers (check over several seeds); legal moves for the active seat only; waitingFor.
