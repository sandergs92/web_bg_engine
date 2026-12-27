Task 3.7b: applying modifier values, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 2 (Modifiers, "Value"); packages/engine/src/modifiers.ts, derived.ts, core-actions.ts, windows.ts; their tests.

CHANGE ONLY: packages/engine/src/modifiers.ts, derived.ts, core-actions.ts, windows.ts, test/modifier-values.test.ts (new).

BUILD
```ts
export interface ModifierSubject { seatId?: SeatId | null; componentId?: EntityId | null }
export function modifierValue(state: GameState, ruleId: EntityId, subject: ModifierSubject): JsonValue | undefined;
```
- The applicable instance with the highest startSequence wins (list order when missing). Scope all always applies; seat when subject.seatId matches; component when subject.componentId matches; zone when that component is in the zone now.
- derived.ts: before evaluating a formula, a modifier for the derived value replaces the result (cloned); subject = the seat of a per-seat value.
- core-actions.ts, subject = the considered seat: a boolean replaces the condition result; an object may have `condition` (boolean) and `budgetExempt` (boolean) and nothing else. For the current phase's actionBudget: a nonnegative safe integer replaces it, also when the phase has none.
- windows.ts: `false` for a template keeps it out of the queue, `true` changes nothing; subject = the source component and the controller seat.
- Any other value type throws an error naming the rule.
- No import cycle: modifiers.ts imports only types and runtime.

ACCEPTANCE tests: a per-seat hand limit raised for one seat; latest wins; zone scope follows a moving card; each kind of rule on and off; exempting one action from the budget; raising the budget; wrong value types; no modifier leaves everything as before.
