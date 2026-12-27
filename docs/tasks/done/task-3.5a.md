Task 3.5a: timing windows and trigger queues, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: runtime_design.md; rule_contract.md sections 2 (Effect templates and triggers), 4 (Order) and 5; design_doc.md rules R3 and R4; packages/engine/src/runtime.ts, prompts.ts, effects.ts, transaction.ts, derived.ts; test/effects.test.ts for style.

CHANGE ONLY: packages/engine/src/windows.ts (new), src/transaction.ts (open the windows around a move), test/windows.test.ts (new). Adapt an existing test only if a project in it has a trigger or rules and now rightly shows window events; report each such change.

BUILD windows.ts
```ts
export interface WindowTrigger { type: string; isPhase: boolean; event: GameEvent; cause: EventCause }
export function openWindow(run: Run, timing: "when" | "after", trigger: WindowTrigger): void;
```
- Emit `window.opened` {windowId, windowName, timing, moveType}, windowId `window:${sequence}`, windowName = trigger.type. Add an OpenWindow to state.openWindows; remove it when emitting `window.closed` with the same payload.
- Collect triggered effects once, when the window opens: templates whose trigger has this timing and whose eventType equals trigger.type or is "any". The condition is evaluated with the trigger event, the source component and the parameters, and must be boolean.
- Sources as in the contract: a non-component rule source triggers once without a component; a component source triggers per component in state order, per matching clause (status mapped), icon and keyword ID, but not from a zone hidden from all. Parameters: template defaults, overridden by the clause's or icon's own.
- For each collected effect emit `effect.queued` {effectId, clauseId, templateId, optional, order, answer:null}, effectId `effect:${sequence}`, parent = window.opened. Fill OpenWindow.queuedEffects while they wait.
- Resolve: lowest `order` first. With several left at the same lowest order, ask the chooser (contract: first active seat, else event actor, else first seat) through askPrompt, required, prompt text "Choose the next effect", one option per effect: type `effect.choose`, payload {effectId, templateId, componentId}. One left needs no question.
- An optional effect asks its controller through askPrompt, not required, prompt text = the template name, one option of type `effect.accept` with payload {effectId}. Declined: emit `effect.resolved` with answer "declined" and do not run it.
- Otherwise run the template's compiled effect with runEffect: scope.event = trigger.event, sourceComponentId, parameters, and a cause with rule {kind:"effectTemplate", id}, effectId = template ID, clauseId, componentId and the moveId of trigger.cause. Then emit `effect.resolved` with answer "forced" or "accepted". Events of the effect have the `effect.queued` event as parent.
- Window and effect bookkeeping events are public, except that an effect from a component the public cannot see (its zone is not public) is owner-only for the zone's owner.
- Before an effect runs, check that its source component still exists; if it moved it still resolves.

In transaction.ts moveBody: the synthetic trigger event has type = move.type, actor = the mover, payload = the move's payload. Open `when` before the primitive resolver is consulted for legality of the changed state, then move.applied and the primitive move, then `after`. The envelope visibility is computed from the state at that point. Window events come before move.applied for `when`, and carry cause.moveId.

OUT OF SCOPE: replaceEvent, triggers on emitted events, core actions, phases, modifiers.

ACCEPTANCE tests: when before and after after the move; condition with eventPayload; "any"; authored order; a tie resolved by a choice, driven through apply(); optional accept and decline; forced never asks; two components with the same clause; clause parameters override defaults; no trigger from a zone hidden from all; rulebook template triggers once; cause.rule, clauseId and componentId; a failing effect rolls the whole move back; replay equality with replayMoves over a game with prompts; projects without rules unchanged.
