Task 3.5b2: after triggers on emitted events, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 2 (Effect templates and triggers); runtime_design.md "What opens windows"; packages/engine/src/windows.ts, transaction.ts, rules-schema.ts, runtime.ts; test/windows.test.ts for fixtures.

CHANGE ONLY: packages/engine/src/windows.ts, transaction.ts, rules-schema.ts, test/event-triggers.test.ts (new).

BUILD
- Export from rules-schema.ts (or a small new constants file) the list of emitted event types a trigger may use, exactly as in the contract's table.
- windows.ts: `resolveEventTriggers(run, fromIndex = 0): boolean`. Walk run.events in order from fromIndex, including events added while walking. For each listed type that some template names in an `after` trigger, countIteration and openWindow("after") with that event as trigger event and a cause {moveId of that event, parentSequence: its sequence}. "any" does not match emitted events. No window when no template names the type. Returns whether any window opened. Endless reactions therefore hit the cap.
- It must be safe with re-runs: it only looks at run.events, never at earlier turnEvents.
- transaction.ts moveBody calls it once after the `after` window (also after a replacement, not after a cancel).
- Validation: a `when` trigger on one of the listed types is an error.

OUT OF SCOPE: core actions, phases, settle.

ACCEPTANCE tests: reaction to component.moved caused by another effect, reading its payload and actor; reaction to a reaction, in order; two templates on one event with an order; no window for unlisted types, unused types, or "any"; a self-triggering rule hits the cap and rolls the move back; a reaction with a prompt suspends and resumes; validator rejection; replay equality.
