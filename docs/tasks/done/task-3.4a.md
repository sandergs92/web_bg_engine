Task 3.4a: the effect interpreter without loops, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md or any .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.

READ FIRST: runtime_design.md (all), rule_contract.md sections 1, 2 (Moves and generated moves), 3 (Effects) and 5 (Which rule caused an event); packages/engine/src/runtime.ts, prompts.ts, transaction.ts, generated-moves.ts, derived.ts (ExpressionContext); packages/engine/test/runtime.test.ts and prompts.test.ts for style.

CHANGE ONLY
- packages/engine/src/effects.ts (new)
- packages/engine/src/types.ts (EventCause additions below)
- packages/engine/test/effects.test.ts (new)

TYPES
- `RuleKind = "coreAction"|"standingRule"|"phase"|"effectTemplate"|"setupStep"|"modifier"|"scoring"`, `RuleReference = {kind:RuleKind; id:EntityId}`.
- EventCause: optional `rule?: RuleReference`, `componentId?: EntityId | null`. Existing events must not gain these keys.

BUILD effects.ts
```ts
export interface EffectScope {
  item?: ExpressionItem;
  outerItems?: readonly ExpressionItem[];
  sourceComponentId: EntityId | null;
  event: GameEvent | null;
  parameters: Record<string, JsonValue>;
  cause: EventCause;
}
export function expressionContext(run: Run, scope: EffectScope): ExpressionContext;
export function runEffect(run: Run, node: EffectNode, scope: EffectScope): void;
```
- expressionContext always reads run.state and run.answer at the time of the call, because both are replaced during a run.
- The acting seat is scope.event?.actor ?? null. It is the actor of every emitted event.
- noop, sequence (in order), if (condition must be boolean).
- template: look up the template, evaluate the parameters in the caller's scope, merge them over the template's own `parameters`, and run its effect with an empty item stack, the same source component and event, and cause.effectId = the template ID. cause.rule stays that of the caller.
- moveComponent: component and zone from expressions; position null or "top" appends, "bottom" is index 0, a number is an index, an Expression may give any of those. For a pool, position is always passed as null. For a grid, a cell is required and position is null. Within the same ordered zone, "top" is the last index after removal. Moving a component to where it already is does nothing and emits nothing. Runs performMove with authority "rules".
- setAttribute and transferAttribute: turn the EffectHolder into a concrete AttributeHolder (item holders by the item's kind; a value item throws). The attribute ID in the effect is the DEFINITION ID, as in expressions, while the primitive moves expect the attribute instance ID: translate it, and throw if it is missing or ambiguous. Setting an attribute to its current value does nothing and emits nothing.
- shuffle: fewer than two components does nothing. Otherwise the primitive with "rules" authority.
- prompt: options from generateMoves with id `prompt`, actor = the prompted seat, static then generated, in the scope's context. Call askPrompt. If a move is returned and its type is primitive, perform it with "player" authority as the prompted seat; then run `then`. If null is returned (declined optional), do nothing more. After askPrompt, `answer` in expressions reads the new answer.
- endGame: throw an error "endGame needs the scoring runtime." for now; endPhase, startModifier, endModifier, replaceEvent and loops: throw an error saying the effect kind is not available yet. They are added by later tasks. An unknown kind throws "Unknown effect kind".
- Move IDs passed to primitives: scope.cause.moveId, or "rule" when null. Never expose this in events: emitted causes come from scope.cause only.

OUT OF SCOPE: loops, windows, core actions, modifiers, phases, scoring.

ACCEPTANCE
- Tests: every node above; top, bottom, index and expression positions on a stack, asserting that the LAST component ID is the top; pool and grid targets; a move out of another seat's hand; no-op moves and sets emit nothing; definition ID to instance ID translation for game, seat, component and item holders; insufficient transfer throws; template parameters and defaults, and that a template cannot see the caller's items; cause.rule, effectId, clauseId and componentId on emitted events; a prompt with static and generated options that is suspended and resumed through the transaction functions, with a primitive answer, a custom answer read by `then`, and an optional decline; determinism.
- About 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
- From the repository root: `npm test`, `npm run typecheck`, `npm run lint` all pass.

Do not commit. Report changed files and test counts.
