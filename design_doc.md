# Web board game engine design

A browser-based engine for prototyping board games. The designer builds a project (table, components, rules) in one web view and plays it at once against bots or invited friends. The engine enforces the rules, derives mechanics from card text, and exposes every mechanic for editing through visual programming.

## Goals and scope

- Prototype a game end to end in the browser, with no build step between editing and playing.
- Enforce rules in the engine. There is no physics, no 3D and no free-form scripting.
- Derive mechanics from card text automatically, and keep every derived mechanic editable in a visual editor.
- Play against bots instantly, or invite friends by link.
- Log every mechanic that triggers or resolves.
- Stay game-agnostic. The engine offers a small set of primitives: components, zones, attributes, derived values and rules. Game-specific concepts such as teams, currencies or area control are built from these inside a project and are never added to the engine.

## Architecture

One engine library runs unchanged in the browser, in the bot worker and on the server.

| Part             | Responsibility                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| Editor (web app) | Design mode edits the project. Play mode runs it. Both live in one view.                                              |
| Engine (library) | Holds game state, validates moves, resolves effects and timing windows, emits events. Contains no UI or network code. |
| Parser           | Turns card text into clauses and maps them to effect templates.                                                       |
| Bot worker       | Runs MCTS on a copy of the engine, off the main thread.                                                               |
| Game server      | Hosts online rooms, runs the engine as the authority, relays events to clients.                                       |
| Storage          | Saves projects, layouts and game event streams as JSON.                                                               |

Engine contract:

- `apply(state, move)` returns `{ state, events }`. It is pure and deterministic.
- `legalMoves(state, player)` lists the options for the next decision, including answers to prompts.
- A move that needs several choices resolves as a chain of prompts, one decision at a time. A prompt can go to any seat, not only the active one.
- A move is a transaction. If a required cost or choice is refused, the move rolls back and is not spent.
- `viewFor(state, player)` removes everything that player may not see.
- All randomness comes from a seeded generator stored in the state.
- State, moves and events are plain JSON.

## User interface

- One screen with no page scrolling. A top bar holds the project name, the
  Design/Play switch, the layout selector, undo and reset.
- The table canvas is the centre and the largest area in both modes, with
  pan and zoom.
- Design mode: a left panel lists components, zones and layouts. Selecting
  one opens its properties in a right panel. Zones are drawn, moved and
  resized on the canvas with grid snapping. Components are placed by dragging
  them from the list onto a zone. Number fields stay in the properties panel
  for precision.
- Play mode: the canvas shows `viewFor` the selected seat, with hidden
  components drawn as backs or counts. A move is made by clicking or dragging
  a component onto a highlighted legal zone. A prompt shows its options as
  buttons. A right panel shows the log as readable nested sentences, with raw
  detail on expand.
- "See everything" is a separate toggle from the log and never removes the
  table.
- Raw JSON is never the only way to do something. A JSON move box exists only
  in a collapsed debug drawer.
- Errors appear next to the control that caused them.

## Data model

All lengths are in millimetres.

| Entity               | Key fields                                                                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project              | name, description, table (width, height), rulebook, component definitions, zones, layouts, attributes, derived values, core actions, standing rules, phases, effect templates, vocabulary |
| Rulebook             | Markdown text, version                                                                                                                                                                    |
| Component definition | type (board, card, token, die), size, states, quantity, attributes, icons, traits, keywords, clauses                                                                                      |
| Component instance   | definition, zone, position in zone, state, owner (seat or none), attributes, child zones                                                                                                  |
| Zone                 | name, type, shape, host (table, board or component), per-seat flag, role granted, visibility, owner, adjacency                                                                            |
| Layout               | name, zones, starting placement of every instance, setup script                                                                                                                           |
| Attribute            | name, type, value; held by the game, a seat or a component                                                                                                                                |
| Derived value        | name, formula over the state                                                                                                                                                              |
| Clause               | source text, effect template, parameters, status (mapped or unmapped)                                                                                                                     |
| Effect template      | text pattern, parameters, Blockly workspace, compiled effect tree                                                                                                                         |
| Modifier             | source, rule it changes, scope, duration                                                                                                                                                  |
| Game state           | seats, phase pointer, zone contents, attributes, active modifiers, pending decision, open windows, generator state                                                                        |
| Event                | sequence number, actor, type, cause, payload, visibility                                                                                                                                  |

## Projects and components

- A project has a name, a description, a rulebook and one 2D table with a set width and height.
- Every component definition has a type, a size, a quantity and designer-defined attributes, such as suit, rank or region.
- **Board:** an image with a size. It can carry its own zones as spaces.
- **Card:** a front and a back face, sized from a preset or a custom size.
- **Token:** a pawn, meeple or custom shape with a colour.
- **Die:** any side count from 2 to 20 with numbered faces, or a custom die where each face has text, an icon and an optional value.
- **States:** any component can have named states that rules set, flip or roll. This covers dials and markers as well as dice.
- **Ownership:** a component belongs to a seat or to nobody. Shared allegiances, such as teams, are modelled with attributes on seats and components and a derived value that relates them.
- **Supply limits:** a quantity is a hard limit or unlimited.
- **Roles:** a component takes its role from the zone it is in, so one piece can mean different things in different places.

Card size presets ([source](https://videogamegeek.com/wiki/page/Card%20Sleeves)):

| Preset            | Size (mm)          |
| ----------------- | ------------------ |
| Standard          | 63.5 × 88          |
| Standard European | 59 × 92            |
| Standard American | 56 × 87            |
| Mini European     | 44 × 68            |
| Mini American     | 41 × 63            |
| Square            | 70 × 70            |
| Custom            | any width × height |

## Table, zones and layouts

- The table has a snap grid. Cell sizes derive from component footprints, so a card zone snaps to card-sized cells.
- A zone is a named region that holds components. Every component instance sits in exactly one zone, and players interact with zones, not loose coordinates.
- A zone is a rectangle on the grid or a free polygon, such as a map region. The contents of a polygon zone arrange themselves.
- A zone sits on the table, on a board or on another component. A card can therefore hold tokens, which travel with it. A rule says what happens to them when the card leaves play.
- A zone can be per seat. The layout then creates one copy for each player.
- A zone can grant a role to the components in it.
- Each zone has a visibility: public, owner only, or hidden from all.
- Adjacency links connect zones and support movement and scope checks (R13). A link can itself be a zone that holds pieces, and adjacency can also be a derived value.

| Zone type | Behavior                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Stack     | Ordered pile: draw, shuffle, peek, place on top or bottom                                              |
| Pool      | Unordered group: take and return                                                                       |
| Grid      | Rows and columns of cells, each holding one component or stack. Rules can read a cell's row and column |
| Row       | Ordered line, such as a market or a tableau                                                            |
| Track     | Ordered spaces, such as a score track                                                                  |
| Hand      | Per seat, visible to its owner only                                                                    |

- A layout saves every zone and the starting placement of every component. A project can hold several layouts, for example one per player count.
- A layout has a setup script: effect templates that run before the first turn to build decks, deal components and ask players for starting choices. The script can read the player count.
- Setup instantiates a layout and runs its script. Teardown returns every component to the layout.

## Cards and effect templates

- **Card layout:** a card face has regions for a title, a text box, icon slots, an image and typed fields. Layouts are reusable across cards.
- **Icons carry rules.** Each icon maps to an effect template or grants an action, exactly as a keyword does (R11). Its parameters come from the card's fields, such as rank or region.
- **Granted actions:** a card can give its holder extra moves while it sits in a given zone.
- **Effect templates** are built in [Blockly](https://www.raspberrypi.org/blog/new-home-for-blockly/), maintained by the Raspberry Pi Foundation since November 2025. A workspace compiles to a JSON effect tree that the engine interprets. No generated code is executed.
- **Block categories:** trigger (timing window), condition, target (scope), query (count, sum, most, ties), effect (move, draw, shuffle, roll, set state, change attribute, pay, prompt, end game), modifier (change a core rule) and replacement (do something else instead).

Parsing pipeline, rerun on every text edit:

1. Normalize the text (R8, R15).
2. Split it into clauses, and extract traits and keywords (R9 to R11).
3. Match each clause to a template pattern through the controlled vocabulary, and extract its parameters (R2, R12, R13).
4. Mark each clause mapped or unmapped, and show the result beside the card.

The project vocabulary binds each game term to an engine concept: a role, a zone, an attribute or a derived value.

The parser is deterministic and never guesses: no match means unmapped. The designer maps an unmapped clause in Blockly, and that mapping becomes a new pattern for later cards. Cards with unique abilities share few patterns, so each of those needs one manual mapping. In play, an unmapped clause does nothing and the log reports it as not enforced.

## Card text rules

The engine treats card text as a formal language: it splits the text into small typed clauses, maps them to reusable templates, and resolves conflicts through explicit precedence. These rules bind the parser, the effect templates and the timing model.

### Card text as a formal language

**R1. The card text is the specification.** Behavior derives from the card text through a defined parse, not from a developer's interpretation.

**R2. Use a controlled vocabulary.** Each rule-bearing word has exactly one engine meaning. For example, "may" marks an optional effect, and "when" and "after" mark distinct timing windows.

**R3. Flag every triggered effect as optional or forced.** Optional effects prompt the player and never resolve automatically.

**R4. Make timing windows first-class.** Effects attach to named windows around game events, so resolution runs as discrete, ordered steps.

### Sources and precedence

**R5. Register every rules source.** Rulebooks, scenario guides, FAQs and component text are all listed, and each engine rule traces to one of them.

**R6. Pin source versions.** Errata and FAQ updates arrive as versioned changes.

**R7. Specific text overrides general rules.** Core rules are overridable defaults, never hard-coded constants.

### Data model

**R8. Clean content data first.** Logic is written against structured records, not raw text.

**R9. The clause is the unit of logic.** Components reference short clauses, and many components share one clause.

**R10. Traits are inert tags.** They have no behavior of their own and exist for targeting and rule variation.

**R11. Keywords are named rule bundles.** Each is implemented once and attached by name.

### Templates and context

**R12. Build templates, not one-off code.** Each clause pattern gets one parameterized template. Hand-coding a single component is the last resort.

**R13. Match on meaning, not shared words.** Similar wording can describe different scopes, such as "adjacent to you" and "in your space". Each scope is its own typed concept.

**R14. Test every clause-to-template mapping.** Near-identical clauses come first.

### Text fidelity

**R15. Store and render text exactly as published.** Unicode is used end to end, and logic keys on stable identifiers, not display names.

## Core rules

Rules that come from the rulebook instead of a card are authored with the same blocks as effect templates.

- **Core actions:** moves every player has in a given state. A state can set an action budget per turn, and modifiers can exempt actions from it.
- **Standing rules:** rules with a condition and no trigger. The engine checks them after every event and resolves them, repeatedly, before play continues.
- **Derived values:** named formulas over the state, such as who controls a zone or a player's hand limit. They are never stored, are shown in the interface, and can be used in any condition.
- **Modifiers:** changes to a core rule's value or test. A modifier applies to one seat or to all, and lasts while its source stays in a zone or until a named event (R7).
- **Replacements:** an effect in a `when` window can replace the event it responds to.
- **Costs:** a cost is paid to the bank, to a zone or to another seat.
- **Turn memory:** conditions can query the events of the current turn, such as whether a component was placed or used this turn.

## Phases and timing windows

- Game flow is a nested state machine the designer edits: setup, rounds, phases, turns, steps and end. Every level is optional.
- Each state defines who is active, which moves are legal, and what ends it.
- Every state change and every move opens a `when` window as it happens and an `after` window once it has resolved (R4).
- Effects whose trigger matches a window queue in it. Forced effects resolve automatically, and optional effects prompt their controller (R3).
- An order written in the rules or on a card is followed. Otherwise the default under Open decisions applies.
- End conditions and scoring are required. Scoring can happen during the game, and an end condition can fire at any point. Bots depend on both.

## Players, bots and online play

- A game has seats. Each seat is a human, a bot or open.
- Play mode starts a local game from the current project in one click and fills empty seats with bots.

Bots:

- A bot uses [MCTS](https://nicolodavis.com/blog/tic-tac-toe/) to explore the game tree and pick a move.
- The default is 1000 iterations per move. The value is configurable per bot seat to adjust playing strength. Games with many options per turn need a higher value.
- Every decision is a move in the tree: actions, each step of a multi-choice action, target choices, and answers to prompts from other seats.
- Results are scored per seat from the final ranking, so the search works with any number of players.
- A bot sees only `viewFor` its seat. Hidden information is dealt at random for each iteration, consistent with what that seat has seen and with the setup script.
- Playouts stop at the end of the game or at a depth cap. At the cap they use the current scores, or an evaluation formula the designer supplies.
- Bots do not negotiate in chat.
- The bot interface is pluggable. A scripted bot follows priority tables authored as templates, for games that define their own automated opponent.
- Bots run in a Web Worker for local games and on the server for online games.

Online play:

- The owner creates a room and shares an invite link. Friends join in the browser and take a seat.
- The server is the authority. Clients send moves, the server validates them with the engine, and it sends each player the events that player may see.
- Rooms have text chat. The engine enforces only what the rules allow, so agreements made in chat are not binding.
- A reconnecting client rebuilds its view from the event stream.

## Game log

- The log is the engine's event stream. Nothing changes state without an event.
- Logged events: moves, state and phase changes, windows opening and closing, triggered effects with their clause and template, forced or optional status and the player's answer, dice rolls with results, shuffles, draws, attribute changes, changes to derived values such as control, modifiers starting and ending, cancelled moves, unmapped clauses skipped, and bot moves.
- Each entry shows a sequence number, the actor, the cause chain (move, clause, effect) and the result. Entries nest under their cause.
- Hidden information is redacted per viewer. Local Play mode can show the full log.
- Replaying the events from the layout and seed reproduces the game exactly. Undo in Play mode, reconnects and tests (R14) all use this.

## Build order

Each step ships with tests that replay event streams.

1. Engine core: state, zones (nested and per seat), attributes, moves as transactions, seeded generator, events, player views.
2. Editor: project, table, components, zones and layouts, plus local Play mode with manual moves and the log.
3. Phases, timing windows and core rules: actions, standing rules, derived values, modifiers, end conditions and scoring.
4. Effect templates in Blockly, the effect interpreter and setup scripts.
5. Card text and icon parser, and the mapping review.
6. MCTS bots, then scripted bots.
7. Online rooms with chat.

## Open decisions

The design assumes these defaults until decided otherwise.

| Decision             | Assumed default                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Stack                | TypeScript throughout, the engine as a standalone package, the table drawn on a 2D canvas, WebSocket sync                          |
| Rulebook             | Stored as versioned Markdown for reference (R5, R6). Core rules are authored as phases and templates, not parsed from the rulebook |
| Simultaneous effects | An authored order wins. Otherwise the active player chooses the order                                                              |
| Accounts             | The owner signs in. Guests join by link with a display name                                                                        |
| Parser assistance    | Pattern matching only. Suggested mappings from a language model could come later, always confirmed by the designer                 |
| Rule authoring       | Blockly with mechanic-level blocks only: no value or expression blocks. Sentences are the readout. Design in authoring_design.md   |
