Task 3.8a: standing rules, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md section 2 (Standing rules) and 5; runtime_design.md; packages/engine/src/effects.ts, runtime.ts, modifiers.ts; test/effects.test.ts for fixtures.

CHANGE ONLY: packages/engine/src/standing-rules.ts (new), test/standing-rules.test.ts (new).

BUILD `checkStandingRules(run: Run): boolean`
- Go through project.standingRules in authored order. Condition: boolean, evaluated without event, items or source component; a boolean modifier on the rule (modifierValue, subject {}) replaces it.
- For the first rule that applies: countIteration, emit `standingRule.checked` {ruleId, matched:true, iteration: run.iterations} with cause.rule {kind:"standingRule", id}, moveId null, and run its template with that rule, effectId = the template ID, the checked event as parent, parameters = the template's own, event null. Then start again from the first rule.
- Rules that do not apply emit nothing. Returns whether any ran. A rule that never stops applying hits the cap and throws.
- Suspended and GameOver pass through.

OUT OF SCOPE: calling it from the transaction.

ACCEPTANCE tests: none applies; one; a chain where the second rule enables the first; authored order; the cap; modifier on and off; non-boolean condition; events and causes; a prompt inside, resumed with executeRun and answerDecision and a test body.
