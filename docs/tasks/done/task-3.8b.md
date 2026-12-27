Task 3.8b: the commit point and the settle run, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 4 (Order, Prompts and resuming); runtime_design.md "A move from start to end"; packages/engine/src/transaction.ts, windows.ts (resolveEventTriggers), standing-rules.ts, modifiers.ts, prompts.ts; test/prompts.test.ts.

CHANGE ONLY: packages/engine/src/transaction.ts, test/settle.test.ts (new). Adapt existing tests only where the contract demands it, and report each change.

BUILD
- `settleBody(run)`: repeat rounds until a round does nothing: checkStandingRules, expireModifiers, resolveEventTriggers for events not looked at yet. A later task adds phase changes and scores in this function.
- After a move run completes (also a cancelled one, and also after being resumed), run settle as a new run of stage "settle", move null, on the committed state. The result of apply is the move's events followed by the settle's. The move counter advances once in total.
- A settle that suspends returns its state with a continuation of stage "settle" whose originalState is the committed state. Register settleBody for that stage in answerDecision.
- A settle that throws in the same apply call as its move: the whole move is rejected; the result is the original state plus one move.rejected, exactly as if the move itself had failed; nothing of the move or settle was published. If the move had been resumed from a prompt, its earlier published events stay and only the last answer is rejected, with the decision still pending.
- Rejected moves do not settle.

ACCEPTANCE tests: standing rule after a move; reaction and standing rule feeding each other to a fixed point; cap in settle rejects the move; prompt in settle suspends, resumes, and a decline of a required prompt is a rejected answer, so the move cannot be taken back; settle failing after a plain move and after a resumed move; a modifier that lasts for one event expires; prompts in both stages of one move, driven to the end, with replay equality and contiguous sequences.
