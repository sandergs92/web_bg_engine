# Authoring design (draft)

How a game designer authors rules in the editor. The editor work is on hold until tic-tac-toe and Regicide pass as hand-written JSON, so nothing here is scheduled yet.

## Decision (25 December)

Rules are authored in Blockly with mechanic-level blocks. The aim is an intuitive way to create, adjust and affect game mechanics, not visual programming. The paper test below supports this: every row marked Blocks, Template or Flow is one short stack of blocks, and the wording in the table is the text on those blocks.

Rules that keep the blocks at mechanic level:

1. **A block is one thing a rulebook says.** Draw, deal round the table, shuffle, move, reveal, pay with cards, skip to a step, the players win. There are no blocks for counting, filtering, indexing or arithmetic.
2. **No value blocks.** No block has an output that plugs into another block. Every slot is a pick-list of project things: zones, card groups, players, trackers, named values, steps.
3. **Quantities are named, not built.** A number slot takes a number or a named value such as "attack value" or "maximum hand". A named value is defined once in a small form or a table, then picked wherever it is needed.
4. **Conditions are picked, not nested.** An "if" block takes a named condition ("the enemy is defeated", "Hearts is active") or one comparison of two quantities. Several conditions combine as a flat "all of" or "any of" list, never as nested logic.
5. **Three block shapes.** A starter ("When a card is played", "At the start of [step]", "Action: [name]"), effects that stack under it, and containers ("for each player", "repeat until", "if / otherwise").
6. **Blocks live on the thing they concern.** Each step, card type or zone has its own small workspace. There is no single large canvas.
7. **The toolbox uses game words.** Categories such as Cards, Turns, Players, Trackers and Winning, never Logic, Math or Variables.
8. **Data stays out of blocks.** The card sheet, tables, the outline and settings keep their own editors.

When a game needs something no block can say, the answer is a new mechanic block or a new named value. It is never a value block.

## Evidence: paper test against Regicide

Every rule in `example_rulebooks/regicide_rules.md` was written out in rulebook wording, as the text that would appear on blocks, and checked against `regicide_mapping.md`. No code was written or run.

Inputs: `regicide_rules.md`, `regicide_mapping.md`, and `rule_contract.md`. The test was run against the 24 December contract and its conclusions were checked against the 25 December version.

Of the 64 numbered rules:

| Kind | Rules | Meaning |
| --- | --- | --- |
| Blocks | 26 | A short stack of general blocks, or a named value they use, that reads like the rulebook |
| Data | 12 | Not blocks: a card sheet, a table, a setting or the turn outline |
| No rule | 14 | Nothing to author: a default, a consequence of another rule, or a clarification |
| Template | 4 | One block for a whole mechanic, because the wording hides a loop |
| Flow | 4 | Needs "skip", "go to" or "take another turn", which the contract has no direct form for |
| Hard | 4 | Does not fit; needs a contract addition or a purpose-built template |

Two consequences:

- **Blocks and JSON are not one-to-one.** The hand-written JSON carries state a designer would never name, so block stacks cannot be recovered from JSON.
- **Blocks are not enough alone.** A fifth of the rules are tables, card data or outline, and four rules need something the general blocks cannot say.

## What the designer works with

| Building block | Used for | Compiles to |
| --- | --- | --- |
| Card sheet | One row per card: suit, rank, value, attack, health | Component definitions and attributes |
| Table | A value looked up by a key, such as hand size by player count | Attributes, or a derived value with `if` |
| Outline | Round, turn and steps, with turn order | Phase definitions |
| Setting | Player count, first player, switches such as solo yield | Project fields and game attributes |
| Named value or condition | A quantity or condition defined once in a small form, then picked in blocks | Derived values |
| Block stack | Setup, actions, triggers, win and loss (the rows marked Blocks below) | Core actions, effect templates, standing rules |
| Template block | A whole mechanic with slots, written once by a developer | The same records, with generated helper state |
| Scenario | "Given, when, then" for a clarification | A replay test on the engine |
| Note | A rule kept for players but not enforced | An unmapped clause, logged as not enforced |

Wording patterns used below:

- **Definition:** "[Name] is [quantity]." and "[Thing] is [term] when [condition]."
- **Verb:** "To [verb] a card, [effect]."
- **Setup:** "[Effect]." in setup order.
- **Action:** "Action in [step]: [name]. [Effect]." with optional "only if [condition]".
- **Trigger:** "When / After [moment], [effect]." with optional "if" and "may".
- **Tracker:** "Track [name] per [scope]." where the scope says when it resets.
- **End:** "The players win / lose when [condition]."

Slots are shown in [brackets]. Each is filled from a list of project terms, so a block cannot refer to something that does not exist.

## Rule by rule

| Rule | Kind | Wording on the blocks, or the data used | Compile note |
| --- | --- | --- | --- |
| 1.1 | Data | Setting: 1 to 4 players | `seatRange` |
| 1.2 | Blocks | "The players win when an enemy is defeated and the [Castle deck] is empty." | Needs the named moment from 7.3 |
| 1.3 | Blocks | "The players lose if the total [value] of the current player's [hand] is less than the damage suffered." | `sum` with `by` |
| 1.4 | Hard | "The players lose if the current player has no available action." | No expression for this; the JSON lists five conditions by hand |
| 2.1 to 2.5 | Data | Card sheet with suit, rank and value columns | Attributes |
| 3.1 | Template | "Build the [Castle deck] in shuffled layers: [Kings] at the bottom, then [Queens], then [Jacks]." | Generates hidden staging zones |
| 3.2 | Blocks | "Move the top card of the [Castle deck] to the [enemy] space." | |
| 3.3 | Blocks | "Shuffle the [number cards], the [Animal Companions] and [Jesters in the Tavern] [Jesters] to form the [Tavern deck]." | Count read from the 3.4 table |
| 3.4 | Data | Table by number of players: Jesters in the Tavern, maximum hand | `if` on `count(seats)` |
| 3.5 | Template | "Each player draws from the [Tavern deck] until they hold [maximum hand] cards." | `repeat` and `forEach` |
| 3.6 | Data | Setting: the first seat starts | |
| 3.7 | Blocks | "To discard a card, move it face up to the [discard pile]." | Defines a verb used by later blocks |
| 3.8 | Blocks | "With [1] player, move both [Jesters] to the [Jester area]." | |
| 4.1 | Data | Outline: Turn, with steps Play or yield, Suit powers, Deal damage, Suffer damage | The JSON merges these into two steps |
| 4.2 | Data | Outline setting on Turn: clockwise | Generates the current-seat attribute |
| 4.3 | Flow | "A player who defeats an enemy skips [Suffer damage] and takes another turn." | Today a flag plus an unchanged seat |
| 4.4 | Flow | Covered by the 9.4 blocks | |
| 5.1 | Blocks | "Action in [Play or yield]: play. Choose a legal play from your [hand] and put it in the play." | Depends on 5.3 to 5.5 |
| 5.2 | Blocks | "The attack value is the total [value] of the cards in the play." | Derived value |
| 5.3 | Hard | "A legal play is one card, or an [Animal Companion] with one other card that is not a [Jester], …" | A rule about a whole set of cards |
| 5.4 | Hard | "… or 2 to 4 cards of the same [rank] with a total [value] of at most [10], …" | Same |
| 5.5 | Hard | "… and a [Jester] is always alone." | Same |
| 5.6 | No rule | Follows from 7.5 | |
| 6.1 | No rule | Default: an effect without "may" is forced | |
| 6.2 | Blocks | "In [Suit powers], each active suit applies once, at the attack value." | |
| 6.3 | Blocks | "A suit is active when the play contains a card of that suit, and the enemy's suit is different or immunity is cancelled." | Expanded once per suit |
| 6.4 | Blocks | "If [Hearts] is active, shuffle the [discard pile], then move [attack value] cards from it to the bottom of the [Tavern deck]." | Hidden counter; "fewer means all" is the block default |
| 6.5 | Template | "If [Diamonds] is active, deal [attack value] cards from the [Tavern deck] one at a time, clockwise from the current player, skipping players who hold [maximum hand] cards." | Two hidden helpers and a `while` |
| 6.6 | No rule | The order of the blocks | |
| 6.7 | Blocks | "The damage of the play is the attack value, doubled if [Clubs] is active." | |
| 6.8 | Blocks | "If the play contains a [Spades] card, add the attack value to shields. Track shields per enemy." | |
| 7.1 | Data | Card sheet columns attack and health | |
| 7.2 | Blocks | "In [Deal damage], add the damage of the play to damage dealt. Track damage dealt per enemy." | |
| 7.3 | Blocks | "The enemy is defeated when damage dealt is at least its [health]." | Defines a named moment |
| 7.4 | Blocks | "When the enemy is defeated: if damage dealt equals its [health], move it to the top of the [Tavern deck]; otherwise discard it." | |
| 7.5 | Blocks | "Then discard all played cards." | |
| 7.6 | Blocks | "Then move the top card of the [Castle deck] to the [enemy] space." | Per-enemy trackers reset here |
| 7.7 | No rule | Same as 1.2 | |
| 8.1 | Blocks | "The damage suffered is the enemy's [attack] minus shields, at least 0. Shields count as 0 while the enemy is immune to [Spades]." | |
| 8.2 | Template | "In [Suffer damage], the current player discards cards from their [hand] one at a time until their total [value] is at least the damage suffered." | Hidden amount owed, `while` with a prompt |
| 8.3 | No rule | Part of "until" in 8.2 | |
| 8.4 | No rule | Same as 1.3 | |
| 8.5 | No rule | Nothing forbids an empty hand | |
| 9.1 | Blocks | "After a [Jester] is played, immunity is cancelled. Track immunity cancelled per enemy." | |
| 9.2 | No rule | Scenario: Spades played before a Jester count afterwards | |
| 9.3 | No rule | Scenario: Clubs played before a Jester are not doubled afterwards | |
| 9.4 | Flow | "After a [Jester] is played, skip [Deal damage] and [Suffer damage]. Its player chooses any player to take the next turn." | Today a flag and a prompt over seats |
| 9.5 | No rule | Follows from 7.5 | |
| 10.1 | Flow | "Action in [Play or yield]: yield. Go to [Suffer damage]." | |
| 10.2 | Blocks | "A player may not yield if every other player has yielded." | Uses the per-player tracker from 10.4 |
| 10.3 | No rule | Follows from 10.2 with one player; scenario plus the solo yield setting | |
| 10.4 | Blocks | "Track yielded per player. Yielding sets it. Playing any card clears it." | |
| 11.1 | No rule | Kept as a note, marked not enforced | |
| 12.1 | Blocks | Same blocks as 3.8 | |
| 12.2 | Blocks | "Action with [1] player: flip a [Jester] in the [Jester area]. Discard your [hand], then draw from the [Tavern deck] until you hold [8] cards." | Reuses the 3.5 template |
| 12.3 | No rule | Scenario: a flip refills against a Diamonds enemy | |
| 12.4 | No rule | Scenario: a flip does not cancel immunity | |
| 12.5 | Blocks | "Flipping is allowed at the start of [Play or yield] and at the start of [Suffer damage]. A flipped Jester cannot be flipped again." | The JSON uses an action in one step and a prompt in the other |
| 12.6 | Blocks | Added to 1.3: "… unless a [Jester] can still be flipped." | |
| 12.7 | Data | Table by Jesters flipped: Gold, Silver, Bronze | |

## What did not fit

**Rules about a whole set of cards (5.3 to 5.5).** The rulebook says which groups of cards are a legal play. The engine needs one decision per move, so the JSON asks for one card at a time and hand-writes the filter for which cards may still join. Deriving that filter from a description of legal groups is not mechanical in general. Proposal: one "combination" template with three shape kinds (a single card, a group sharing an attribute with size and total limits, and a named card that pairs with one other). It covers Regicide and the common set-collection cases. General set rules stay out of scope.

**"Has no available action" (1.4).** Designers write this constantly: stalemate, forced pass, elimination. The contract has no expression for it, so the JSON spells out every reason an action might be unavailable, and it will go stale when an action is added. Proposal: a contract expression that is true when a seat has at least one legal move. With it, rule 12.6 also needs no special wording for 1.4, because flipping a Jester is an action.

## Findings

1. **The compiler must generate hidden state.** The Regicide JSON has 12 game attributes. A designer would name five of them (damage dealt, shields, immunity cancelled, Jesters flipped, the solo yield switch). The other seven (`currentSeat`, `stepDone`, `skipDamage`, `owed`, `drawsLeft`, `drawSeat`, `won`) exist only to make loops and step skipping work. Four of the 12 zones are staging zones for the same reason.

2. **Flow control is the largest missing block family.** "Skip this step", "go to that step", "take another turn" and "choose who goes next" are ordinary rulebook language. The contract expresses them through flags that end conditions read. The block compiler can generate those flags, but a contract effect that ends the current step or names the next one would be simpler for both.

3. **Named moments are needed.** "Defeated" is a term the designer defines once and then uses as a trigger ("when the enemy is defeated") and as a reset point ("per enemy"). The contract has no custom events. The compiler has to place the check where the condition can become true.

4. **Tables, the card sheet and the outline are first-class.** They carry 12 of 64 rules. Without them that data would be pushed into blocks, where it reads badly.

5. **Clarifications are tests, not rules.** Six rules (9.2, 9.3, 10.3, 12.3, 12.4 and part of 12.6) say what happens in a corner case. Nothing is authored for them; they pass or fail depending on how other rules were written. They belong in the editor as scenarios the designer can run, which is also what R14 asks for.

6. **Authoring forces the ambiguities into the open.** `regicide_rules.md` lists 12 places where the rulebook is silent. The editor meets each of them as a block default, such as "move N cards" moving all of them when fewer exist. Defaults must be visible on the block, or the designer will not know a choice was made.

## The three decisions

**1. What is stored.** The block stack is the source: each block's type and its slot values, saved as the Blockly workspace. Its sentence form is generated from the same data for the rulebook view and the log. JSON is compiled output and is regenerated on every edit. Each compiled record keeps the identity of its block stack, so the log and validation messages can point back to it. This is the existing Clause entity (source text, template, parameters, status) used for rulebook rules as well as card text. The hand-written tic-tac-toe and Regicide JSON stay as engine fixtures and are not opened in the block editor.

**2. What happens when no template fits.** In order:

1. General blocks, which covered 26 of the 30 rules here that need blocks or a template.
2. Template blocks for whole mechanics.
3. A note: the rule stays in the rulebook text and the log reports it as not enforced. This is the design document's existing behaviour for an unmapped clause.
4. A developer writes the effect tree in the advanced drawer and saves it as a new block.

Step 4 replaces "the designer maps it with expression blocks". It means new blocks are ongoing developer work, and the toolbox decides which games can be authored without help.

**3. Where slot values go.** They are passed as template parameters. The contract has a `parameter` expression and a `template` node that takes parameters, so one block type compiles to one shared effect template and each use supplies its slot values. This is what R12 asks for. Compile-time expansion is used only where a slot changes the structure, such as one named condition per suit. Generated helper attributes and zones take names derived from their block stack, and the editor never shows them outside the debug drawer.

## Acceptance test for the block editor

Re-author tic-tac-toe, then Regicide, using only the building blocks above. The compiled projects must play the same seeded games, move for move, as the hand-written JSON fixtures. The scenarios from finding 5 must pass. An automated check confirms that no block in the toolbox has a value output.

Templates this needs: shuffled layers, draw until, deal round the table, pay with cards, combination, and for tic-tac-toe a line of N in a grid.

## Questions for the orchestrator

These affect the contract, so they are worth raising before the Regicide JSON is final:

1. Can an effect end the current step or name the next phase directly, in place of the `stepDone` and `skipDamage` flags?
2. Can an expression report whether a seat has a legal move?
3. Effect events already carry a clause and template identity. Do events caused by core actions, standing rules and phase effects carry one too, so the editor can map every event back to a block stack?

None of them blocks the current engine tasks.

## Limits of this test

- It covers one game. Regicide has no board movement, area control, hidden roles, bidding or simultaneous choice.
- The wording was judged by reading. Nobody has tried to build these rules from a toolbox, so whether the blocks feel intuitive is untested.
- Rule 4 of the decision (conditions are picked, not nested) is the likely pressure point. Conditions that need more than one comparison must become named conditions, and it is not yet known how often that will feel awkward.
- "Blocks" means the wording maps to contract features that exist or are planned. Nothing was compiled.

A second paper test on a different kind of game, with a board and movement, would show whether the block list holds before any editor work starts.
