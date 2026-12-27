Task 3.9a1: entering and leaving phases, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 2 (Phases), 3 (endPhase), 4 (Phase flow); runtime_design.md; packages/engine/src/windows.ts, effects.ts, core-actions.ts, modifiers.ts, rules-schema.ts, runtime.ts.

CHANGE ONLY: packages/engine/src/phases.ts (new), types.ts, rules-schema.ts, effects.ts, test/phases.test.ts (new), test/effects.test.ts (the "not available yet" list).

BUILD
- Types and validation: effect `{kind:"endPhase"; nextPhaseId?: EntityId}` with a known phase; GameState optional `phaseRequest?: {nextPhaseId: EntityId}`.
- effects.ts endPhase: throws without a current phase. Without nextPhaseId it takes the current phase's own; null throws. Stores phaseRequest (last wins) and emits `phase.requested` {phaseId, nextPhaseId} with the scope's cause.
- phases.ts `enterPhase(run, phaseId)`: leave from the innermost phase outwards up to the lowest phase that stays active. The target never stays active: an active target is left and entered again. Each left phase emits `phase.exited` {phaseId, kind, nextPhaseId}. Then enter from the outermost new phase down to the target, then the target's first child in authored order, and so on. Entering one phase: set phasePointer; turn handling; `when` window for "phase"; `phase.entered`; `after` window. The trigger event has actor null and payload {phaseId, kind}. If phaseRequest is set after a phase was entered, do not go into its children.
- Turn handling for kind "turn", see "Turn number" in runtime_design.md: `turn.changed` {previous, turn} before the windows; turnEvents then starts with it.
- `findTransition(run): EntityId | null` in this order: phaseRequest; the outermost of the ancestors and the current phase whose endCondition is true gives its nextPhaseId; for the current phase with a null endCondition, its nextPhaseId when its budget is used up, or when it has no children and no legalMoveIds. An `end` phase gives null. endCondition must be boolean. It does not clear phaseRequest; enterPhase does that when it starts.
- Causes: rule {kind:"phase", id}. The budget rule is shared with core-actions.ts: export and reuse, do not copy.

OUT OF SCOPE: calling these from the settle run, ending the game.

ACCEPTANCE tests on runs: steps of a turn; into children; back to an ancestor; next turn number and turnEvents; first turn stays 1; outermost condition wins; budget, budget 0, modified budget; automatic phase; endPhase plain, named, last wins, and requested while entering; windows see phaseId and kind; event order and causes.
