# Project context

## Source of truth

Read `design_doc.md` and `AGENTS.md` before implementation. The design document wins over code. The engine is game-agnostic, standalone TypeScript with no UI or network code. `apply(state, move)` is pure and deterministic and returns `{ state, events }`; all state, moves, and events are plain JSON; all randomness uses the seeded generator in state; every state change has an event; refused required choices/costs roll back the move.

## Stack and repository layout

- Package manager: **npm workspaces** (`npm` 11 is installed; pnpm is not).
- Language: strict **TypeScript**, ESM.
- Tests: **Vitest** (`npm test`).
- Typecheck: **TypeScript project references** (`npm run typecheck`).
- Lint: **ESLint** (`npm run lint`).
- Editor: **React + Vite**, with the table rendered on a **2D canvas**. Design and Play modes share one view and switching modes does not require a rebuild.
- Sync: **WebSocket** for online rooms.
- Packages:
  - `packages/engine`: standalone deterministic engine, JSON contracts, effect interpreter, replay, and player views; no UI/network.
  - `packages/parser`: deterministic card-text/icon parser; depends only on engine data contracts.
  - `packages/bot`: MCTS and scripted bots; depends on engine, no UI/network.
  - `apps/editor`: React/Vite editor and local Play mode; browser worker integration.
  - `apps/server`: authoritative WebSocket rooms and chat; no game-rule implementation.
- Root scripts run tests, typecheck, and lint across all workspaces. Use `npm test --workspace @web-bg/engine` (and equivalent workspace flags) for focused tests.

## Conventions

- All lengths are millimetres. Preserve published Unicode text exactly; logic uses stable IDs, never display names.
- Use stable string IDs and plain JSON records/arrays; no classes, functions, `Map`, `Set`, `Date`, or `undefined` in persisted state/moves/events.
- `GameState` carries an immutable snapshot of its `Project` and selected `layoutId`, so the two-argument `apply(state, move)` contract needs no hidden configuration.
- Events have monotonically increasing sequence numbers, actor, type, cause, payload, and visibility. The authoritative event stream is stored outside `GameState` and supplied explicitly to replay/redaction helpers. Replay starts from a layout plus seed and consumes the event/move stream deterministically.
- `PlayerView` is an explicit redacted DTO: it excludes the authoritative project/layout snapshot, generator, and event log. `viewFor(state, player)` projects state; a separate `redactEventsFor(events, state, player)` helper projects a supplied event stream. Hidden zones/components and private prompts are omitted, child references are filtered, and modifier/window details are omitted entirely until step 3 defines their visibility model. Owner-only events with multiple viewers are also omitted because step 1 cannot tailor their payloads per viewer. Emission-time event visibility is authoritative for history; public events are restricted to known step-1 types/payload fields, unknown public types are omitted, and descendants of omitted/unverifiable causes are omitted. Public holders/cells require exact nested fields, orders must be string arrays, and other public payload values must be primitives; object-valued public attribute changes are omitted in step 1 because arbitrary JSON keys cannot be distinguished safely from hidden metadata. Full replay remains the privileged unredacted log.
- A rejected move returns the prior game data with only event-log metadata advanced and a `move.rejected` event; no cost, random draw, pending decision, or other game data is spent. Every public apply attempt consumes one `nextMoveSequence`; each emitted event consumes one `nextEventSequence`. Internal resolvers return updated metadata and top-level apply must not double-count it. This preserves the required cancelled-move log without throwing away the transaction result.
- Internal zone resolution throws descriptive errors for invalid moves; only the top-level public `apply` converts them to `move.rejected` rollback results. Ordered zones use zero-based positions with position 0 first/top. Grid cells may hold ordered stacks; occupancy alone is not invalid. Authored direct zone adjacency is bidirectional; derived adjacency arrives with derived values in step 3.
- Optional triggered effects prompt; forced effects resolve automatically. Authored simultaneous-effect order wins, otherwise the active player chooses.
- Core rules are data-driven overridable defaults. Parser matches controlled patterns only; no match is explicitly `unmapped` and does nothing in play except log that it is not enforced.
- Until step 3 adds phases/core actions, any valid seat may invoke the step 1 primitive attribute/zone moves through public `apply`, except explicit per-seat hand ownership. Exhaustive legal-move enumeration is impossible for unbounded attribute/grid domains, so `legalMoves` temporarily returns only pending-decision options that public apply accepts, or `[]` without a prompt. Step 3 adds authored core-action generation.
- Keep tasks to one module/feature, roughly 1–3 source files plus tests. Run focused tests, then root `npm test`, `npm run typecheck`, and `npm run lint` after every worker task. Reviewer must approve before commit.

## Commands

```sh
npm install
npm test
npm run typecheck
npm run lint
npm test --workspace @web-bg/engine
npm run dev --workspace @web-bg/editor
npm run dev --workspace @web-bg/server
```

## User-provided decisions

- **Numeric attributes are safe integers:** every numeric attribute balance and every numeric `attribute.set` value must satisfy `Number.isSafeInteger`. A transfer amount and both source/target balances before and after must also be safe integers. Unsafe or non-integer values are rejected and the public move rolls back. This supersedes the earlier attempted floating-point rounding guards and makes integer debit/credit arithmetic exact whenever all accepted inputs and results are safe integers.

## Decisions made unattended

- **npm workspaces instead of pnpm/yarn:** the specification leaves package manager open; npm is already installed and provides workspaces without adding a global tool.
- **Vitest + ESLint + strict tsc:** lightweight TypeScript-native testing/linting with one consistent root command set; the specification does not name tools.
- **React + Vite for the editor:** component-based editing and fast refresh best support the required edit-then-play workflow; only the 2D canvas and TypeScript stack were specified.
- **Separate parser and bot packages:** preserves the standalone engine boundary while matching the architecture's separate parser and bot-worker responsibilities.
- **Project snapshot inside `GameState`:** makes `apply(state, move)` self-contained, pure, replayable, and independent of external mutable configuration.
- **Rejected moves emit `move.rejected` and advance only log sequence metadata:** the specification requires cancelled moves in the log and transaction rollback; retaining all other prior state enforces rollback while preserving an auditable rejection. A structurally valid seat actor receives an owner-only rejection; a missing/unknown actor receives a hidden-from-all rejection with null actor/cause IDs where necessary rather than an invented seat. Public rejection reasons are fixed safe categories; raw resolver error text and payload identifiers are never persisted.
- **Git repository initialized locally:** the directory had no `.git`; task-level commits are required by `AGENTS.md`.
- **Event stream external to `GameState`; explicit redacted view DTO:** review of task 1.1 showed that embedding the log would complicate rollback and that `Omit<GameState, "generator">` could leak hidden layout starting placements. Keeping the stream external and projecting state/events separately satisfies the two-argument contracts without hidden state or nested-data leaks.
- **Deterministic per-seat instantiation:** a per-seat template zone becomes `${templateZoneId}::${seatId}` for each seat. A layout placement into a per-seat template is resolved using the component's owner seat; an unowned/ambiguous placement is invalid. This implements the layout rule directly and avoids parser-like guessing.
- **Explicit zone semantics:** ordered positions are zero-based with 0 first/top; grid occupancy may form an ordered stack because the design allows a component or stack per cell; direct authored adjacency is symmetric. `zone.shuffle` uses concrete zone-instance IDs, matching legal-move enumeration. Internal zone errors are translated only by public `apply`, keeping rollback/rejection logging in one place. Every apply attempt consumes one move-sequence value and each event consumes one event-sequence value.
- **Attribute ownership/defaults:** `Project.attributes` defines game-held attributes; component definitions supply component defaults and layout instances override them by `definitionId`; seats arrive with their attribute instances. Play moves change existing attributes rather than creating ad hoc records. Game/seat attributes are public by default; component attributes inherit zone visibility because the data model has no separate attribute-visibility field.
- **Generic costs and core randomness:** numeric attribute transfers model costs without adding a currency primitive. Numeric values use the user-provided safe-integer rule above. Accepted public moves emit `move.applied` before cause-linked resolution events; rejected moves emit only actor-visible `move.rejected`. Step 1 proves seeded randomness with stack shuffles; top-card draws use ordinary position-0 `component.move`, while die-face/random-state effects wait for the step 4 interpreter.

- **Finite legal options before authored actions:** attribute values and grid addresses have unbounded domains, so exhaustive primitive enumeration would be infinite. Until step 3, `legalMoves` filters only the current pending decision's options through pure public apply and returns `[]` otherwise; manual primitive apply remains available. This preserves actual executable options without inventing wildcard moves.
- **Attribute form defaults:** IDs stay read-only and default inputs commit on blur so incomplete text can be typed. A visible form note states that changing an attribute type applies a fresh empty default for the new type (string `""`, number `0`, boolean `false`, JSON `null`); the reference model still validates the complete edit and all existing references.
- **Canvas arrangement is presentational only:** engine state stores membership, not loose component coordinates. The renderer computes hosted frames recursively with cycle detection, grid cells from maximum zone footprints and cell addresses, horizontal row/track/hand flow, wrapping pool flow, and 2 mm stack offsets. `zone.componentIds` is the sole presentational ordering source, including grid stack offsets; `ComponentInstance.position` is not used for drawing and mismatches are not normalized into game state. Computed scale must be positive and finite, and every zone member plus reverse membership is validated. These choices only draw the table and never become game state, positioning rules, or move validation.
- **Layout validation scope:** shared definition edits validate every layout, while placement edits replace and validate only the selected layout with supplied seats. Layout form drafts update component.zoneId and zone.componentIds atomically before engine Apply; setup scripts remain unexecuted until step 4.
- **Zone geometry and validation:** rectangle zones require finite x/y and positive finite width/height; polygon zones require at least three finite points. The zone form keeps raw geometry text until blur, and a visible note explains that changing shape kind replaces geometry with a default 10×10 rectangle or a three-point triangle. Zone edits run every layout through `initializeGame` with the editor's supplied seats, using the engine as the authority for host instances, owners, per-seat placements, adjacency, and other existing invariants.
- **Stable editor identities:** ordinary project/component edits keep definition IDs immutable. Type changes may not contradict existing appearance kinds, and state/attribute list additions/removals must preserve unique IDs and all instance references rather than silently renaming IDs or dropping data. Current reference checks cover typed instance state/attribute overrides and card layout/face fields; phase/formula/effect reference validation arrives with the step 3/4 schemas.
- **Additive editor visual schema:** scout found that board images, card faces/layouts, token appearance, and die faces were missing. Add optional `ComponentDefinition.appearance` and `Project.cardLayouts` so existing fixtures remain valid; new editor projects always emit them. Appearance is a kind-matched union: board `{image:string}`; card `{front:CardFace,back:CardFace}`; token `{shape:"pawn"|"meeple"|"custom",color:string,customShape:Point[]|null}`; die `{sideCount:number,faces:DieFace[]}` with 2–20 sides and one face per side. `DieFace` has stable `id`, exact `text`, nullable `icon`, and nullable numeric `value`. `CardFace` has `layoutId`, exact Unicode `title`/`text`, nullable `image`, icon IDs, and typed `fields` JSON. Reusable `CardFaceLayoutDefinition` records `id`, `name`, and mm-positioned `regions` (`title`/`text`/`icon`/`image`/`field`, with stable region IDs and nullable `fieldAttributeId`). Face field keys must be declared by the selected layout's field regions. Images are stored as strings only; the engine never fetches them.
- **Authoritative replay versus redacted streams:** replay always consumes authoritative moves/full events. Integration compares direct and replayed final states, then compares each seat’s projected view and redacted stream. A redacted stream is not expected to reconstruct hidden authoritative state; online visible-projection/reconnect behavior belongs to step 7.
- **Conservative step 1 redaction:** hidden state/prompt data is omitted rather than guessed visible. Modifier/window details are omitted until step 3 supplies their visibility model. Multi-viewer owner-only events are omitted because their current payloads cannot be tailored per recipient. Event history uses emission-time visibility, known public payload whitelists, and cause-chain filtering rather than reevaluating current zone membership. Public nested metadata requires exact schemas; object-valued public attribute changes are omitted until a safe JSON visibility schema exists, while sole-owner views and full replay retain them.

## Step 3 rule contract

`rule_contract.md` records the unattended JSON expression/effect/trigger/phase/scoring/runtime decisions needed because the design leaves those schemas unspecified. Step 3 implements only the primitive rule runtime in that contract; step 4 adds Blockly workspaces, full template compilation/validation, and setup scripts. No generated code is executed. Read it before all step 3 tasks.

## Current verification baseline

Last known-good committed baseline after step 1 task 1.3 (`cd2ee26`): 32 engine tests pass; root `npm test`, `npm run typecheck`, and `npm run lint` pass. Layout initialization and zone queries/moves are implemented with event metadata.

Build steps 1 and 2 are complete at `3753388` and `44a82a3`. Step 2 integration has 233 passing tests plus typecheck, lint, and editor production build. Step 3 task 3.1 (rule schemas) is in progress; `rule_contract.md` defines the additive expression/effect/phase/scoring/runtime contracts and the step-3/step-4 boundary. Default images are replaceable strings; browser mounted interactions and some geometry/canvas coverage remain untested. `npm install` reports three development-toolchain audit vulnerabilities; no audit fix has been applied. Latest process rules: keep shared files short, put attempt/review history in `history.md`, and keep worker diffs under about 300 changed lines.
