# Project context — current facts

## Sources and archives

- `design_doc.md` and `AGENTS.md` are the governing sources; the design document wins over code. Its **User interface** section governs the current step 2b milestone.
- `rule_contract.md` is the current step 3 JSON/runtime contract, including the latest user-provided revisions. Read it before every step 3 task.
- `decisions.md` archives rationale only. **Subagents do not read it.**
- `history.md` contains attempt/review history and is not required reading for workers.

## Stack and repository layout

- Package manager: npm workspaces (npm 11 installed; pnpm is not installed).
- Language: strict TypeScript, ESM.
- Tests: Vitest. Typecheck: TypeScript project references. Lint: ESLint.
- Editor: React + Vite with a 2D canvas. Design and Play share one view without a rebuild between them.
- Online sync: WebSocket, planned for step 7.
- Existing workspaces: `packages/engine` (standalone deterministic engine, no UI/network) and `apps/editor` (React/Vite Design and local Play).
- Planned workspaces from the architecture: `packages/parser`, `packages/bot`, and `apps/server`.

## Current engine and editor conventions

- All state, moves, and events are plain JSON. Lengths are millimetres and published Unicode is preserved exactly. Logic uses stable IDs, not display names.
- `apply(state, move)` is pure and deterministic and returns `{state, events}`. Randomness comes only from the seeded generator in state. Every state change has an event; refused required costs/choices roll back.
- Numeric attributes, set values, transfer amounts, and before/after balances must be safe integers.
- The complete authoritative event stream is **outside GameState**. GameState holds only `turnEvents` for the current turn; it has no `eventHistory` field. PlaySession/server/replay storage holds the full stream.
- Effect fields naming a component, zone, or seat use Expressions. Core actions and prompts may generate finite options from array expressions. `replaceEvent` cancels or replaces only in `when` windows.
- `PlayerView` is an explicit redacted DTO, not the authoritative project/generator/full log. Hidden zones/components and other players’ prompts are omitted. Public events use explicit type/payload schemas; unknown types and unverifiable cause chains are omitted. Multi-viewer owner-only events remain omitted until per-viewer payloads exist.
- Replay consumes authoritative moves/full events. A redacted stream is not used to reconstruct hidden authoritative state.
- Core rules are data-driven and overridable. Parser matching is deterministic: no match means `unmapped`, with no guessed behavior.
- Worker tasks cover one module/feature, about 1–3 source files plus tests, and stay under about 300 changed lines including tests. Run focused tests, root tests, typecheck, and lint after every task; reviewer approval precedes commit.

## Commands

```sh
npm install
npm test
npm run typecheck
npm run lint
npm test --workspace @web-bg/engine
npm test --workspace @web-bg/editor
npm run build --workspace @web-bg/editor
npm run dev --workspace @web-bg/editor
npm run dev --workspace @web-bg/server
```

## Current user-provided requirements

- Dynamic effect targets use Expressions, including source component, event actor/payload, component zone/owner, per-seat zone copies, next/previous seat, and array filtering.
- Core actions and prompts may generate finite move options from array expressions with evaluated payloads and deterministic IDs.
- `replaceEvent` cancels or replaces the triggering event only in `when` windows.
- Full authoritative history stays outside GameState; GameState holds only current-turn events and has no `eventHistory` field.
- Step 3 includes Design editors for phases, core actions, standing rules, derived values, and scoring, plus Play displays for derived values and legal moves.
- This file contains current facts only; past rationale is archived in `decisions.md`, which subagents do not read.

## Current step 2b interface requirements

- One screen with no page scrolling: top bar, left component/zone/layout list, largest central pan/zoom canvas, and right properties/log panels.
- Design supports selection, component drag/drop onto zones, and zone move/resize with grid snapping plus precision number fields.
- Play uses the selected seat’s view, hidden backs/counts, click/drag moves onto highlighted legal zones, and prompt-option buttons.
- See everything and full-log toggles are independent and never remove the table. Raw JSON is confined to a collapsed debug drawer; errors appear beside their controls.
- Playwright must load the app, perform a Design edit and Play move by clicking, and save Design/Play screenshots. The orchestrator must inspect both images before accepting step 2b.

## Current verification baseline

- Build step 1 is complete at `3753388`: deterministic engine core, transactions, replay, and redacted views.
- Build step 2 is complete at `44a82a3`: editor forms, visual schemas, zones/layouts, canvas, local Play, nested logs, and exact replay. Integration baseline: **233 tests**, typecheck, lint, and editor production build passing.
- Step 2b is complete at `77dc3ce`: responsive shell/panels, Design drag/drop and zone geometry, seat projection, Play click/drag moves, readable nested logs, and independent toggles. Baseline: **301 unit tests plus one Playwright test**, typecheck, lint, and editor build passing. Both screenshots were personally inspected and accepted with nonblocking notes about small canvas labels and default zone overlaps.
- Step 3 tasks 3.1a-1 (`1744577`), 3.1a-2 (`88e49ff`), 3.1b (`8ea967c`), and 3.1c (`1c201c1`) are complete: dynamic contracts, reference/replacement validation, and phase initialization defaults. Current baseline: **361 tests**, typecheck, lint, and editor build passing. Task 3.2 (dynamic expressions and generated options) is in progress.
- Replacement validation permits `replaceEvent` only in direct `when` templates and rejects standing-rule references. Core-action resolver replacement semantics are not yet defined and were not invented during validation.
- Known nonblocking issues: public apply lacks a mocked envelope-metadata failure test; phase budget/cap boundary values lack explicit tests; default `board.png`/`card-back.png` have no bundled assets; several browser-mounted form/Play/canvas paths and some geometry/style branches lack direct tests; npm reports three development-toolchain audit vulnerabilities.
- The latest `AGENTS.md` and `design_doc.md` process/specification edits are uncommitted user work and are excluded from implementation commits.
