Task 3.10b1: movement and shuffle events per viewer, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 5 (What each viewer sees); packages/engine/src/view.ts (redactEventsFor), zones.ts (eventVisibility), random-actions.ts, transaction.ts (envelopeVisibility), events.ts; test/view.test.ts.

CHANGE ONLY: packages/engine/src/view.ts, zones.ts, random-actions.ts, transaction.ts, events.ts, test/event-view.test.ts (new). Step 1 expectations about the visibility of component.moved, zone.shuffled and move.applied change by contract; adapt those tests and report each change.

BUILD
- component.moved keeps full data in the authoritative event. Visibility: "public" when the source or target zone is public; otherwise "owner-only" with the owners of all owner-only zones involved; otherwise "hidden-from-all".
- redactEventsFor: a viewer who can see the source or the target zone gets component.moved whole; everyone else gets it with componentId, position and cell null. zone.shuffled: whole for those who can see the zone, otherwise without `order`. "Can see" comes from the zone definition and the zone's seat.
- move.applied is public: it holds only the move type. move.rejected stays with its actor.
- Owner-only events may have several viewers.
- An event whose parent is not visible is kept, with parentSequence pointing to the nearest visible ancestor, or null.

ACCEPTANCE tests: a draw from a hidden deck to a hand as seen by the owner, another seat and in the full log; playing from a hand; discarding; a shuffle of a hidden and a public stack; parents re-linked; over a small random game with several seeds, no redacted stream contains the ID of a component that the viewer has not been able to see.
