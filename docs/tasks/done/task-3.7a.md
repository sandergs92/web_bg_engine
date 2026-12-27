Task 3.7a: starting, ending and expiring modifiers, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: rule_contract.md sections 2 (Modifiers) and 5; runtime_design.md; packages/engine/src/types.ts (ModifierTemplate, ModifierInstance), effects.ts, runtime.ts; test/effects.test.ts.

CHANGE ONLY: packages/engine/src/modifiers.ts (new), types.ts, effects.ts, test/modifiers.test.ts (new), test/effects.test.ts (the "not available yet" list).

BUILD
- ModifierInstance gains optional `sourceZoneId`, `startSequence` (sequence of its modifier.started event) and `templateId`.
- `startModifier(run, template, scope)`: evaluate sourceId, the scope's ID, value and sourceZoneId now. Instance ID `${template.id}:${sequence of the started event}`, so one template can be active several times. Emit modifier.started {modifierId, ruleId, sourceId}. Duration `source` requires the source to be in sourceZoneId now, otherwise throw.
- `endModifier(run, id, scope)`: a template ID ends all its instances, an instance ID one; none found does nothing. Emit modifier.ended {modifierId, ruleId, sourceId} per instance.
- `expireModifiers(run): boolean`: ends, in order, instances whose duration is over, and returns whether any ended.
  - source: the source component is no longer in sourceZoneId or no longer exists
  - event: an event of that type with a sequence above startSequence is in run.events or state.turnEvents
  - events: nextEventSequence - 1 - startSequence >= count (events after the start, whatever their type)
  - sequence: nextEventSequence > endSequence
- cause.rule: startModifier and endModifier keep the scope's cause; expiry uses {kind:"modifier", id: templateId ?? id}.
- effects.ts calls the first two for its two nodes.

OUT OF SCOPE: applying the values, calling expireModifiers from the transaction.

ACCEPTANCE tests: each scope evaluated at the start (a later change of the state does not change it); each duration just before and at its end; `event` ignores an earlier event of that type; two instances of one template; ending by template and by instance; source not in its zone throws; events and causes; no state change without an event.
