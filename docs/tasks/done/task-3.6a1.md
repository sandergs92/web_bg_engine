Task 3.6a1: the core action module, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 1 (Values and context), 2 (Moves and generated moves, Core actions, Phases); packages/engine/src/derived.ts, generated-moves.ts, types.ts; test/generated-moves.test.ts and expressionFixtures.ts.

CHANGE ONLY: packages/engine/src/core-actions.ts (new), test/core-actions.test.ts (new). Pure functions only; nothing calls them yet.

BUILD
```ts
export interface AvailableAction { action: CoreActionDefinition; cost: number; budgetExempt: boolean; moves: Move[] }
export function activeSeats(state: GameState): SeatId[];   // seats in seat order; [] when nobody is active; all seats when there are no phases
export function availableActions(state: GameState, seat: SeatId): AvailableAction[];
export function matchAction(state: GameState, move: Move): AvailableAction | null;
```
- Expressions see eventActor = the seat: use a synthetic event {actor: seat, type:"action", payload:{}} as context.event.
- With a current phase: the seat must be active and the action listed in that phase's own legalMoveIds. Without phases: every action, every seat. An ended game has none.
- activeSeat may give a seat ID, an array of seat IDs or null; anything else throws; unknown seats throw.
- condition must be boolean. cost: null or 0 means free, a nonnegative safe integer otherwise, anything else throws. A cost above 0 without costEffect makes the action unavailable.
- Budget: count nonexempt `action.taken` events in turnEvents after the last `phase.entered` event of the current phase (all of turnEvents if there is none). When actionBudget is reached only budgetExempt actions stay available. 0 is a valid budget. No phase, no budget.
- moves = generateMoves with source id = action.id. An expression error is thrown, not hidden. An action without moves is left out.
- matchAction compares actor, type and payload deeply, ignoring key order and move ID, in authored order; the first match wins.

ACCEPTANCE tests: static and generated moves; inactive seat; several active seats; unlisted action; an action listed only on the parent phase; condition; each cost rule; budget reached, exempt, 0, and counted from the last phase entry; without phases; matching with reordered keys, a forged ID, a forged payload and a forged actor; purity.
