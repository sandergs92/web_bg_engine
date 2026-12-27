Task 3.4b: loop effects with prompts inside, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md or any .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.

READ FIRST: rule_contract.md section 3 (Effects); runtime_design.md; packages/engine/src/effects.ts, runtime.ts (countIteration), derived.ts (evaluateItems, withItem); packages/engine/test/effects.test.ts.

CHANGE ONLY
- packages/engine/src/effects.ts
- packages/engine/test/effect-loops.test.ts (new)

BUILD in runEffect
- repeat {times, do}: times is a nonnegative safe integer evaluated once. Each pass pushes the zero-based index as a value item.
- forEach {of, do}: items from evaluateItems, evaluated once before the first pass; each pass pushes that item. An element that changed zone during the loop is still visited.
- while {condition, do}: condition evaluated before each pass, must be boolean; no item is pushed.
- Every pass of every loop calls countIteration(run) before running its body. Zero passes count nothing.
- Pushing an item: it becomes scope.item, the previous scope.item goes to the front of outerItems. The caller's scope is not changed.
- `Suspended` passes through untouched.

OUT OF SCOPE: everything else.

ACCEPTANCE
- Tests: draw N cards from a stack with repeat; deal one card to each seat with nested repeat and forEach, using item depth 0 and 1; forEach over a zone whose cards move away during the loop; while that stops when a stack is empty; while with a prompt inside that ends when an option payload says done, driven through suspend and resume over at least three answers with a replay check that all events are returned once; optional decline inside a loop read through answer ["declined"]; cap exceeded inside nested loops rolls the move back; negative, fractional and non-numeric times throw; non-boolean condition throws.
- About 250 changed lines including tests. Never compact code to save lines.
- From the repository root: `npm test`, `npm run typecheck`, `npm run lint` all pass.

Do not commit. Report changed files and test counts.
