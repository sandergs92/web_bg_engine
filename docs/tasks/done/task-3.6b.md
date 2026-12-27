Task 3.6b: the hasLegalMove expression, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 1 (hasLegalMove) and 2 (Core actions); packages/engine/src/core-actions.ts, derived.ts, rules-schema.ts; test/core-actions.test.ts.

CHANGE ONLY: packages/engine/src/types.ts, rules-schema.ts, core-actions.ts, derived.ts, test/has-legal-move.test.ts (new).

BUILD
- Type `{kind:"hasLegalMove"; seatId: Expression}`; validate seatId like other seat IDs.
- core-actions.ts: `hasLegalMove(state, seat, derivedStack): boolean`. True when some availableActions entry has a move that can be paid for and performed: run the costEffect on a scratch run (createRun; a Suspended cost counts as payable), then the primitive resolver with "player" authority on that scratch state; a custom move needs no resolver. Errors from the cost or the primitive mean "not this move". Errors in conditions or move generation are real errors and pass through. State is never changed.
- availableActions gets an optional derivedStack argument that is passed into every ExpressionContext it builds.
- derived.ts evaluates the kind by calling core-actions.ts (the one import cycle allowed by runtime_design.md; only call it inside functions). Guard: key "hasLegalMove" in derivedStack, whatever the seat; if it is already there, throw a cycle error.
- Validator: reject hasLegalMove reached from a core action's condition, cost, costEffect, moves or generatedMoves, from a phase's `active`, and through any derived value (transitively) that those use. The message names the action or phase. It stays valid in effects, trigger conditions, standing rules, end conditions, scoring and other derived values.

ACCEPTANCE tests: true and false; inactive seat false; no budget false; unaffordable false; custom move true; primitive that the resolver refuses false; without phases; use inside a derived value; runtime cycle guard by evaluating a hand-built state that skips validation; validator rejections, one indirect through two derived values; state unchanged and no events.
