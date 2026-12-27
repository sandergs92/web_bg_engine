Task 3.14a: Regicide setup as project JSON, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: a sample JSON file may be as long as it needs; keep the test file under about 350 lines. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: example_rulebooks/regicide_rules.md (all) and example_rulebooks/regicide_mapping.md; rule_contract.md sections 1, 2 and 3; packages/engine/src/types.ts; apps/editor/src/samples/tic-tac-toe.json and packages/engine/test/tic-tac-toe.test.ts as an example. Do NOT read or touch the PDF.

CREATE ONLY
- apps/editor/src/samples/regicide.json: a complete Project as plain JSON, for now with setup only. Generate it with a throwaway script outside the repository if you like; the JSON is the source.
- packages/engine/test/regicide-setup.test.ts, loading the JSON with readFileSync, public API only.
No game logic in TypeScript, nothing Regicide-specific in the engine. If something cannot be expressed or the engine misbehaves, stop and report exactly what.

CONTENT
- rulebook.markdown: the text of regicide_rules.md. Source: id `regicide-rulebook`, title "Regicide rules (A4)", version "A4-2021-10-19", kind rulebook. Every rule record uses it. Names of rule records start with the rule numbers, for example "3.1 Build the Castle deck".
- seatRange 1 to 4. ruleConfig.maxAutomaticIterations 1000.
- 54 component definitions, quantity 1, type card, 63.5 x 88 mm, IDs like `hearts-7`, `clubs-ace`, `spades-king`, `jester-1`, `jester-2`, each with a simple card appearance (title such as "7 of Hearts") and the attributes suit, rank ("2".."10","ace","jack","queen","king","jester"), value, attack, health (0 where not relevant; rules 2.x and 7.1). One instance each, with the definition's ID.
- Zones as in the mapping file, laid out without overlap on a table of 900 x 600 mm: castle, tavern, kings, queens, jacks, jesterBox, healing (stacks, hidden from all); discard (public stack); enemy, attack, played (public rows); jesters (public pool); hand (per seat, owner only). Hosts: table.
- Layout: kings, queens, jacks in their stacks; the 40 other cards in tavern; both Jesters in jesterBox.
- Game attributes and the seat attribute `yielded` exactly as in the mapping file, with sensible defaults; `currentSeat` is a string set during setup.
- Derived values `maxHand` and `tavernJesters` by number of seats (rule 3.4).
- Setup script, in order: shuffle kings, queens, jacks; move kings, then queens, then jacks one by one to the top of castle; move the right number of Jesters to tavern; alone, move both to `jesters`; shuffle tavern; deal one card per seat, maxHand times, from the top of tavern; move the top of castle to `enemy`; set currentSeat to the first seat.
- Phases: root phase `match` with children round `game` and `end`; `game` > turn `turn` > steps `attack` then `suffer` (next phase of attack is suffer, of suffer is turn, of turn is turn, of game and match is end). active = currentSeat. attack has no legal actions yet, which would end it at once: for now give attack an endCondition literal false. Scoring: score and result by `won`, endReason "Game over".

ACCEPTANCE tests, for 1, 2, 3 and 4 seats: the first enemy is a Jack; the castle has 11 cards, from the top 3 Jacks, 4 Queens, 4 Kings; hand sizes 8, 7, 6, 5; Jesters in the tavern 0, 0, 1, 2 and the others in jesterBox or, alone, in `jesters`; all 54 cards are in exactly one zone; same seed gives the same game, another seed a different one; 0 and 5 seats are refused; viewFor a seat shows its own hand only, and neither the castle, the tavern nor another hand's card IDs appear anywhere in the serialized view; replayGame.
