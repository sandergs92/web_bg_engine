# Project context — current facts

## Sources and archives

- `design_doc.md` and `AGENTS.md` are the governing sources; the design document wins over code. Its **User interface** section governs all editor and Play work.
- `rule_contract.md` is the step 3 JSON and runtime contract. Read it before every step 3 task.
- `runtime_design.md` says where the rule runtime code lives and how it fits together. Read it before tasks 3.3 to 3.9.
- `docs/reports/` has one report per finished game: contract additions, changes of the interface, open points.
- `ui_design.md` is the specification of the interface. **Required reading for every task that touches `apps/editor`.** `rule_contract.md` section 7 lists the presentation data.
- `decisions.md` archives rationale only. **Subagents do not read it.**
- `history.md` contains attempt/review history and is not required reading for workers.

## Stack and repository layout

- Package manager: npm workspaces (npm 11 installed; pnpm is not installed).
- Language: strict TypeScript, ESM.
- Tests: Vitest. Typecheck: TypeScript project references. Lint: ESLint.
- Editor: React + Vite with Mantine 9 and Tabler icons for all controls, and a 2D canvas for the table. Design and Play share one view without a rebuild between them.
- Online sync: WebSocket, planned for step 7.
- Editor source: `src/shell` (top bar, menus, debug drawer; `Workspace.tsx` is the root), `src/play` (Play screen, choices, log), `src/table` (layout, scene, drawing, stage; `hex.ts` and `square.ts` for the cells of grids), `src/theme` (all colours and sizes), `src/design` (Design mode: `DesignScreen.tsx` with `surfaces.tsx`, `selection.ts`, `context.ts`; `edit.ts` and `edits/` for every change of a project; `tree/`, `inspectors/`, `fields/`; the surfaces `table/`, `sheet/`, `cardFace/`; `canvas/` for handles), `src/templates` (new projects), `src/samples`, `workspaceState.ts` and `playSession.ts` (pure state), `autosave.ts`, `assets.ts` (pictures).
- Existing workspaces: `packages/engine` (standalone deterministic engine, no UI/network) and `apps/editor` (React/Vite Design and local Play).
- Planned workspaces from the architecture: `packages/parser`, `packages/bot`, and `apps/server`.

## Current engine and editor conventions

- All state, moves, and events are plain JSON. Lengths are millimetres and published Unicode is preserved exactly. Logic uses stable IDs, not display names.
- `apply(state, move)` is pure and deterministic and returns `{state, events}`. Randomness comes only from the seeded generator in state. Every state change has an event; refused required costs/choices roll back.
- Numeric attributes, set values, transfer amounts, and before/after balances must be safe integers.
- The complete authoritative event stream is **outside GameState**. GameState holds only `turnEvents` for the current turn; it has no `eventHistory` field. PlaySession/server/replay storage holds the full stream.
- Effect fields naming a component, zone, or seat use Expressions. Core actions and prompts may generate finite options from array expressions. `replaceEvent` applies only to move `when` windows, never phase changes.
- `PlayerView` is an explicit redacted DTO, not the authoritative project/generator/full log. Hidden zones/components and other players’ prompts are omitted. Public events use explicit type/payload schemas; unknown types and unverifiable cause chains are omitted. Multi-viewer owner-only events remain omitted until per-viewer payloads exist.
- States, moves, events and projects that the engine returns are immutable and share structure. Tests and development builds freeze them (`setImmutabilityGuard`), so writing to one throws; copy first (`packages/engine/test/cloneState.ts`, or `structuredClone`).
- `npm run bench` measures speed and rewrites `benchmarks.md`. Move generation for playouts uses `possibleMoves`; interfaces use `legalMoves`.
- Replay consumes authoritative moves/full events. A redacted stream is not used to reconstruct hidden authoritative state.
- Core rules are data-driven and overridable. Parser matching is deterministic: no match means `unmapped`, with no guessed behavior.
- Worker tasks cover one module/feature, about 1–3 source files plus tests, and stay under about 300 changed lines including tests. **Never compact code or tests to meet the limit:** one statement per line, lines of at most 100 characters, functions that fit on a screen; the limit is a guide for splitting tasks, and a readable file that is longer is better. New files under `apps/editor/src/table` and `src/play` are formatted with `npx prettier@3 --print-width 100`. Run focused tests, root tests, typecheck, and lint after every task; reviewer approval precedes commit.

## Files you must not touch

- **Never delete, move, clean or revert a file or folder you did not create in your own task**, even if it is untracked and looks generated. Other people work in this repository at the same time. Report it instead.
- Never run `git clean`, `git stash`, `git checkout`/`git restore` on files outside your task, or `rm -rf` in the repository.
- `example_rulebooks/` holds the user's rulebooks. Read the `.md` files there; never open, change or remove the PDFs.

## Commands

```sh
npm install
npm test
npm run typecheck
npm run lint
npm run bench
npm test --workspace @web-bg/engine
npm test --workspace @web-bg/editor
npm run build --workspace @web-bg/editor
npm run dev --workspace @web-bg/editor
npm run test:browser --workspace @web-bg/editor
npm run shots --workspace @web-bg/editor -- <folder>
npm run sample:yacht --workspace @web-bg/editor
npm run sample:hex --workspace @web-bg/editor
npm run sample:town --workspace @web-bg/editor
npm run dev --workspace @web-bg/server
```

## User requirements that still apply

- `replaceEvent` applies only to moves in a direct `when` trigger, never to phase changes.
- **The stop after step 3 and the hold on the rule editors are lifted (user, 26 December).** Work continues in Parts A to E of `plan.md`, in order. The rule editors are built in Part E from `authoring_design.md`; they replace tasks 3.11a to 3.11c. One stop for the user is left: in Part E, once tic-tac-toe is authored entirely in the editor.
- `authoring_design.md` is no longer on hold, but only Part E tasks build from it.
- Step 3.13 ships a complete tic-tac-toe game as project JSON only: two seats alternate on a 3x3 grid, three in a row wins and ranks first. If something is inexpressible, extend the contract, never the engine with game-specific rules.
- **A five-dice game, "Yacht dice" in the app** (user, 29 December), between S1 and Part C, as project JSON only. Rules: `example_rulebooks/yacht_rules.md`, mapping: `yacht_mapping.md`. No trademarked name, text or artwork from its rulebook anywhere in the repository.
- After tic-tac-toe, step 3 also ships Regicide for 1 to 4 seats as project JSON only, loadable as a sample. Rules: `example_rulebooks/regicide_rules.md`. How each rule is expressed: `example_rulebooks/regicide_mapping.md`. Nothing Regicide-specific in the engine. Table talk limits are not enforced.
- Interface: one screen without page scrolling, canvas dominant, raw JSON only in the collapsed debug drawer, errors beside their control. Playwright covers real drag, resize and play, and `no-ids.spec.ts` fails when an internal ID or engine word shows in Play or in Design outside Advanced; `no-sample-names.test.ts` fails when the source names a sample or one of its IDs; the orchestrator inspects screenshots.
- `AGENTS.md`, `design_doc.md` and `authoring_design.md` belong to the user. Workers never change them; the orchestrator edits them only where the user's instructions say so.
- Rules are restated in our own words. No rulebook text or artwork in the repository or the app. Workers never open the PDFs.

## Decisions made unattended

- **Expression additions** (`item.depth`, value items, `at`, `if`, `mod`, `turn`, `answer`, `cellComponents`, per-seat derived values). Without outer items "who controls a zone" and per-seat hand limits, both named in the design document, cannot be written.
- **Prompts resume by re-running the move** from its original state with recorded answers, instead of storing a position in a queue. The engine is deterministic, so this gives exact replay and rollback and supports prompts at any depth.
- **`cost` is an amount, `costEffect` pays it.** The design allows payment to the bank, a zone or a seat, which only effects can express.
- **Rulebook triggers are global**; component-sourced triggers need a component that references them.
- **Modifier values** replace the rule's value; the latest applicable modifier wins.
- **Projects without rules keep free manual moves** and the step 1 event shapes; rules turn the runtime on.
- **Phase flow details** (enter first child, outermost end condition first, meaning of a null end condition) are in `rule_contract.md`.
- **Regicide, solo yield: not allowed.** "Every other player has yielded" is always true when there are no other players. Attribute `soloMayYield` lets a designer switch it.
- **Regicide, other ambiguities** A2 to A12 are listed with reasons in `example_rulebooks/regicide_rules.md`.
- **Moves commit once resolved.** Later automatic steps, such as suffering damage, are a separate run. Otherwise a player could draw cards, dislike them, and undo the play by refusing to discard.
- **Shared outcomes need `results` next to tied `ranks`.** If every seat ranks 1 after both a win and a loss, bots cannot tell them apart.
- **Setup scripts move from step 4 to step 3**, since Regicide needs them. Only their Blockly editing stays in step 4.
- **Projects define seat attributes and a seat range**, because a sample must work for any allowed seat count.
- **The top of a stack is the last component ID.** Position 0 is the bottom. This reverses the step 1 decision that position 0 is the top, which later work contradicted: a null position appends, the canvas draws the last card on top, and clicking a stack picks the last card. Keeping 0 as the top would put every dropped card at the bottom. No behaviour changed; one test title did.
- **`endPhase` effect, accepted.** It ends the current step or names the next phase, so "skip to" and "take another turn" need no flag attributes. It takes effect after the move has resolved and standing rules were checked.
- **`hasLegalMove` expression, accepted, but not for standing rules.** It tries every available action, which is too costly to repeat after every event. Regicide rule 1.4 asks it once, on entering step `attack`. That is also more exact: a standing rule would see an empty hand right after a player plays their last card, and end the game wrongly. It checks conditions, budget, cost and the primitive move, not later effects, because those could ask the same question again.
- **A move must be legal when it is made.** Otherwise an illegal move could ask players questions before being refused. The cost: a `when` effect cannot make an illegal move legal.
- **Triggers on emitted events use a fixed list** (in `rule_contract.md`), only with `after`. Window, effect, prompt and move bookkeeping events are left out, so that a rule cannot react to its own bookkeeping.
- **The sample of Part C is called "Three crowns" in the app** (`king` in file names and scripts): no trademarked names in the app, as for Yacht dice and Dice town. Decided by the orchestrator, one string to change.
- **Values that depend on hidden cards are tracked, not guessed.** Every evaluation for a view records the zones and nonpublic events it read, also through modifiers and `hasLegalMove`. If a player may not see one of them, the value is left out, and so are ranking and ranks while the game runs. Counting cards or events stays public.
- **A prompt shows its options in full to the asked seat**, also hidden cards, because that is how a rule lets a player look at cards. Moves of core actions that name a card the seat cannot see are left out instead; drawing is a custom move whose effect takes the top card.
- **All states of a game share one project object.** Copying it at every step made moves slower as projects grew. Engine code must never change `state.project`; use `cloneState` to copy a state.
- **Grids may declare rows and columns, and moves may carry a label.** Without a declared size an empty grid cannot show its cells. Without labels players would read "attack.done: true"; the wording belongs to the rule author, so it is part of the authored move.
- **Fixes the orchestrator makes after a review are reviewed again** before they are committed.
- **Events did not identify every rule.** A cause had a clause and an effect ID, but nothing for core actions, standing rules, phase effects, setup steps or modifiers. `EventCause.rule` adds the kind and ID of the authored rule.
- **Card moves are logged per viewer** with the identity removed when hidden. The old rule hid a card played from a hand from everyone else's log.
- **Loading and new games (3.13b).** Only changes to the project or its layout count as unsaved edits; seat count and played moves do not. Reset replays the same seed, New game picks a random one in the browser, so the engine stays deterministic.
- **`possibleMoves` next to `legalMoves`.** Checking every option with a full `apply` was 72% of a playout step. A playout that picks from `possibleMoves` and picks again after a refusal gives every legal move the same chance, so the search stays exact.
- **The speed target counts steps without game setup.** A bot starts its iterations from the current state, so dealing a new game is not part of its work.
- **Mantine 9 with Tabler icons.** Mature, accessible, MIT licensed, supports React 19, and brings menus, dialogs, drawers, segmented controls and themes in one package.
- **Presentation is project data.** Names, helper values, pins, highlights, card styles and token shapes are optional fields that the engine only validates, so every game is shown well without code that knows it.
- **The hand is drawn in a tray at the bottom of the canvas,** not at its rectangle on the table. It stays readable at any zoom, and cards can be dragged from it.
- **Rule numbers moved from names to `reference`.** Names such as "5.1 Play a card" are read by players. The number is kept on the record, and Part E's "why" trace can use it.
- **`shownInPlay: "whenNotEmpty"`.** The solo Jester box would otherwise be an empty frame in every other game.
- **The view follows the seat to act** in a local game, after the pieces have moved (at most 700 ms). A click on a player's chip fixes the view.
- **`helper` hides a value from lists and the log only.** A pin, a highlight or a value named in a prompt was placed on purpose, so it shows.
- **The log tells net movements.** Passing through a helper zone is left out, a pile the viewer cannot see into ends a card's journey, and cards that were mixed in a helper zone are counted, never named.
- **Size and back of a hidden piece are public,** as on a real table; its front, name and state are not. A face-down piece in an open zone keeps its cell for everybody; in a zone a player cannot see into the cell is hidden as well.
- **Player rules in the samples** are written for players. The numbered restatement in `example_rulebooks/` stays the source for implementation.
- **Design has surfaces.** The work area switches between the table, the sheet of pieces and card faces by tabs; Part E adds its outline and block workspaces as more surfaces. One selection, one tree and one inspector serve all of them.
- **One table layout is chosen for Design and Play together,** in the top bar when a project has several, as `design_doc.md` lists it.
- **Pictures stay out of the engine.** `Project.assets` is saved and exported, but the engine gets the project without it, because every edit copies the project.
- **No rules yet means free play.** A template can be tried at once: pieces are dragged freely, and the top card of a hidden pile can be drawn.
- **Bots, step 6:** once a game has bot seats, the view stays on the human seat by default instead of following the seat to act. The user asked for this; build it with the bots.
- **Bots, step 6:** a playout must not know future rolls or shuffles. The generator is re-seeded for every iteration, from the bot's own generator, so that the search stays repeatable without knowing the game's. The user asked for this.
- **Two pieces in one grid cell are allowed.** `design_doc.md` says a cell holds a component or a stack, so Design does not refuse it.
- **Task texts live in `docs/tasks/`,** with `common.md` as the general rules for interface tasks; finished ones in `docs/tasks/done/`. Drafts for Part C are in `example_rulebooks/`.
- **Design shows the starting position, Play the game after setup.** `initializeGame(..., { setup: false })` gives the first.
- **A card's paper lives on the card.** The paper of a card face is the one most of its cards have; changing it leaves cards with their own paper alone.
- **`CardRegionStyle.color`** is new: a fixed colour for a region. It had no place in the data.
- **Nothing is loaded from the network for a picture.** Only pictures stored in the project are shown; links in an opened project stay in its data and are reported.
- **Playouts report only value changes that a rule can notice.** `apply(state, move, { values: "rules" })` plays the same game; all other values are calculated when something reads them. Interfaces and replays use the default. Both modes agree in everything a rule can notice.
- **Speed goal for every game** (user, 30 December): 1,000 bot iterations in about 3 s for each game in `benchmarks.md`; where a game misses it, `benchmarks.md` says why.
- **Bots, step 6, thinking time** (user, 30 December): a bot thinks for a set time, with the number of iterations as an upper limit, so that a slow game gives a weaker bot and not a long wait.
- **Bots, step 6, shortened playouts** (user, 31 December): a playout may stop early only where the game has a score before its end, or where the designer supplies an evaluation, as `design_doc.md` allows. A game without either, such as Hex, is played to its end in every playout, within the time limit.
- **Bots, step 6, several workers** (user, 31 December): a bot runs its playouts in several workers at once, as many as the machine sensibly allows, and adds up their results. Each worker gets its own generator, derived from the bot's, so that a search stays repeatable for a given number of workers. `benchmarks.md` then also gets 1,000 iterations measured that way for every game, next to the figures for one worker.
- **Bots, step 6, cheaper steps on large boards** (noted, not built): (1) pick one possible move without building the list: draw one of the generated items at random, build only its move, and draw again when it is refused. Offering all moves is about a fifth of a step on Hex 11 by 11, and the change is general and small. It must give every possible move the same chance across several actions, so the items of all actions are counted first. (2) After a counter only its own group can have become a winning chain; the rules look at all groups of that player, about 40% of a step. This needs a way to ask for the group of one cell, or values carried over from the state before.
- **Standing rules of the user (29 December).** (1) Every addition to the contract made for one game names, in that game's mapping file, at least one other game or common mechanic it also serves; if none can be named, it is too narrow. (2) At the end of every part `progress.md` and `context.md` are brought up to date before the next begins. (3) After Part E the bots (step 6) come before the card text parser (step 5); what a player knows from cards shown to them belongs to the bots. (4) In Part E a reaction to a moment and a rule that holds while something is true look different and never share their opening word (`ui_design.md` section 6).
- **Score sheets are presentation** (`Project.sheets`): rows name values, previews and actions of the rules. The rules do not know that a sheet exists, so a game plays the same without it.
- **One move with a selection instead of one move per combination.** Choosing dice to keep would be 32 moves, choosing from a hand of ten a thousand. `select` lets the player choose; `possibleMoves` offers the proposed choice, and `randomSelection` draws a fair one for playouts.
- **A check mark shows a chosen piece;** what choosing means ("Keep") stands in the action bar and in the accessible name.
- **Named values are calculated once per state** (`derived-memo.ts`). Values that count events are thrown away when `derived.changed` events are added. A working state inside a run never has a memo longer than one expression.
- **Rules of a sample give IDs to things made in Design** (`ids` in `yacht-rules.json`, used by `mergeRules` in the tests), because designers never see or choose an ID.
- **Connected groups instead of "a path from A to B".** `groups` gives the groups; what a group must touch is an ordinary condition, so that Hex, Y and five in a line use the same expression.
- **Which cells and zones are neighbours is public,** and is not tracked as a read of a hidden zone.
- **The end bar lists players by place;** "win", "draw" or "loss" stands there only when the places do not already say it.
- **Kept answers belong to published states.** Offered moves, named values, the index of pieces by cell and the shape of a board are kept as long as the state or project object lives. This rests on the rule that published states and projects never change; the guard in tests freezes them.
- **Rules never name a board that only one table layout has.** The layout's setup writes its zone into a game attribute, and the rules read that.
- **A piece the viewer may not know has an opaque key** (`table/pieceKeys.ts`), made from its zone and place. Choices and moves translate it back in `src/play`; its ID never reaches the scene or the page.
- **Equal pieces on one pile are presentation.** Rules see single pieces. Face-down pieces form a pile by the look of their back, so that a pile never tells which hidden cards are equal.
- **Card effects are clauses mapped to shared templates with parameters.** Text and rule cannot differ: a test fills the template's text pattern with the parameters and compares it with the card's text. The parser (step 5) must produce the same clauses.
- **Dice town, order of income:** red cards counterclockwise from the player on the roller's right, then blue and green, then purple, through `trigger.order`; equal ones without a question.
- **Tests of a sample use the exported sample,** not a second table made for tests. A small test table had its own starting states and hid a fault in the setup of Dice town.
- **Symbols are a starter set, not a limit** (user, 1 January). Every picture of the project can be a symbol wherever a built-in one can; the eight symbols added for Dice town had no second use, which breaks the rule that an addition must serve another game. No further built-in symbols for single games.
- **Hex, the swap:** the second player's counter goes to the mirrored cell, letter and number exchanged (user's decision).
- **What only the interface shows costs playouts nothing:** a helper value such as the winning chain is not read by a rule and is never calculated in a playout.
- **A browser test waits for a real signal, never for time or a name.** Clicks inside a polling loop need a limit; opening a project is over when `window.__loadVersion` (development only) has changed. Failures are never explained by "timing", and the suite always runs with its default number of workers.
- **Browser tests run against a finished build** (`npm run serve:test`, started by Playwright) and refuse a server that is already running on port 4173, because it may show older code.
