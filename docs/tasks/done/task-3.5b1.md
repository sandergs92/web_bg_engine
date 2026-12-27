Task 3.5b1: move replacement, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 3 (Replacing a move), 4 (Order); runtime_design.md; packages/engine/src/windows.ts, effects.ts, transaction.ts, runtime.ts; test/windows.test.ts for fixtures.

CHANGE ONLY: packages/engine/src/runtime.ts, effects.ts, transaction.ts, windows.ts (only if needed), test/replacement.test.ts (new), test/effects.test.ts (the "not available yet" list).

BUILD
- Run gets `replacement: { effect: EffectNode | null; scope: EffectScope; templateId: EntityId } | null`, null at first, and `replaceable: boolean`, true only while the `when` window of a player's move resolves. Avoid an import cycle for the scope type (a type-only import is fine). The replaceEvent node sets run.replacement; the last one wins; it throws when replaceable is false.
- After the `when` window closes with effect null: drop all game data changes of this move, also those of other `when` effects. Take the original state's game data (including generator and modifiers) but keep the current event counter, move counter and turnEvents. Emit `move.cancelled` {moveId, cancelled:true, replacementEffectId:null}. No `after` window. It is a normal result, not a rejection.
- With an effect: emit `move.replaced` {moveId, cancelled:false, replacementEffectId: templateId}, run the effect with its stored scope and the move.replaced event as parent, and skip move.applied and the primitive move. The `after` window still opens.
- Both events: parent null, cause.rule of the replacing template, and the visibility and viewers the original move.applied would have had (the primitive is resolved before the window, so it is known).
- legalMoves: a cancelled move is not legal, a replaced one is.

OUT OF SCOPE: core actions, costs, phases, triggers on emitted events.

ACCEPTANCE tests: cancel restores data changed by an earlier `when` effect and random draws; replacement runs, the original does not; `after` window follows a replacement; optional replacement declined leaves the move alone; accepted through a prompt and resumed; hidden and owner-only visibility; a failing replacement rejects the move; replaceEvent outside a `when` window throws; last one wins; replay equality.
