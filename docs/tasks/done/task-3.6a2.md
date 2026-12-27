Task 3.6a2: core actions in the move transaction, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 2 (Core actions), 4 (Two modes, Order) and 6 (legalMoves); runtime_design.md; packages/engine/src/core-actions.ts, transaction.ts, windows.ts, effects.ts, legal.ts; test/windows.test.ts, replacement.test.ts.

CHANGE ONLY: packages/engine/src/transaction.ts, legal.ts, test/core-action-moves.test.ts (new). Adapt existing tests only where the contract demands it, and report each change.

BUILD
- moveBody order: match the action on the original state; check legality; `when` window; unless cancelled or replaced: costEffect, move.applied and the primitive move (a custom type only gets move.applied), `action.taken` {actionId, budgetExempt}, the action's effect template; then the `after` window and event triggers.
- Legality check before the window: with phases a move that matches no available action is rejected with "Move is not available.". Without phases an unmatched primitive move stays legal if it resolves; an unmatched custom type is "Unsupported move type.". For a matched action run costEffect and the primitive on a scratch run (createRun on a copy) and reject if that fails; if the cost asks a question, skip this check.
- After the window the condition is not checked again, but the cost and the primitive must still succeed.
- cause.rule = {kind:"coreAction", id} for the cost, move.applied, the primitive's events, action.taken and the effect. For the effect, cause.effectId is its template ID and parameters are the template's own. scope.event is the synthetic trigger event of the move, so its payload is readable. A template that also has a `trigger` may be an action's effect; the trigger is ignored then.
- move.applied visibility: from the primitive's events, public for a custom type.
- The primitive runs with "player" authority.
- legalMoves(state, seat) without a pending decision, when the rule runtime is on and the game is running: every move of availableActions that apply accepts: no `move.rejected` and no `move.cancelled` in the result; one that suspends on a prompt is legal. Without rules: [] as now. With a pending decision: as now.

OUT OF SCOPE: hasLegalMove, phase changes, settle, modifiers.

ACCEPTANCE tests: move by action and its events in order; costs to the bank, to another seat and to a zone; unaffordable cost is not legal and changes nothing; custom move whose effect reads eventPayload; effect failure rolls back the cost; a prompt in the effect; replaced action pays nothing and emits no action.taken; forged payload rejected; budget used up by moves through apply; legalMoves equals exactly what apply accepts; cause.rule on every event; replay equality.
