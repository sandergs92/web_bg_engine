Task 3.10b2: schemas for rule events, derived.changed and rule identity, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 5 (all); packages/engine/src/view.ts, transaction.ts, derived.ts (onZoneRead); test/event-view.test.ts.

CHANGE ONLY: packages/engine/src/view.ts, transaction.ts, test/rule-events.test.ts (new).

BUILD
- Public payload schemas for every event type in the contract's table. Primitive fields only, except ranking (string array), and ranks and results (flat records) of game.ended. Unknown types stay left out.
- cause: keep moveId, clauseId, effectId, parentSequence and rule; componentId only when the viewer can see that component's current zone.
- `derived.changed` {derivedValueId, seatId (null for shared), value}: when a settle run completes, or a run ends the game, compare every derived value before the move with after it (a value that throws counts as null) and emit one event per change, after all other events except game.ended. cause: the move's ID, no rule. Public when both evaluations read only public zones, otherwise hidden-from-all. It never triggers effects. For a settle that suspended, "before" is the state before the move; keep what you need in the continuation only if it cannot be computed again.

ACCEPTANCE tests: each public type passes and a tampered payload does not; componentId in causes; derived.changed for shared, per-seat, hidden, and unchanged values; identity: one project that uses a core action with cost and effect, a card clause trigger, a standing rule, phase changes, a setup-like template, a modifier that expires and scoring, played through apply; every event except window.*, move.applied without an action, move.rejected, game.initialized and derived.changed has cause.rule with the right kind and an ID that exists in the project.

ALSO: `game.initialized` carries the random seed. Anyone who knows it can compute the order of every deck. redactEventsFor must leave `seed` out for every player (the authoritative event keeps it). Adapt the tests that expect it and the sentence for this event in apps/editor/src/PlayMode.tsx (eventSentence), so that it reads well without a seed.
