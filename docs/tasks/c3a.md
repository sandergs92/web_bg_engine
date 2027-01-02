Tasks C3a1 and C3a2: the base game of Part C as rules JSON. Do only the run you were asked for. Read first: AGENTS.md, context.md, example_rulebooks/tkid2_rules.md (sections 1 to 10 and "Ambiguities resolved"), example_rulebooks/tkid2_mapping.md, and of rule_contract.md the parts on expressions, effects, phases, setup, scoring, prompts, `topVisible`, `componentEffect`, `distinct`. Never open a PDF. The mapping is how it is meant to be built; where the contract cannot do what it says, stop and report, do not change the engine and do not force it.
Models for form and style: apps/editor/src/samples/town-rules.json, packages/engine/test/town-table.mjs, townFixtures.ts, town.test.ts.

Files (create): apps/editor/src/samples/king-rules.json; packages/engine/test/king-table.mjs and .d.mts (a small table: eight region zones as pools with the 13 borders, supply, france, space1 to space8, hand, discard, court, discs, bag, regionDeck, box; the pieces with their quantities; no starting states or values of its own, everything comes from the rules file); packages/engine/test/kingFixtures.ts; packages/engine/test/king.test.ts (and king-actions.test.ts in C3a2).
Names: in the app the sample is called "Three crowns"; the rulebook text in the JSON is written in our own words. Each rule names its number in `reference` ("4.4"). Names of zones, pieces and values that a player sees are plain English ("Court", "Supply", "Regions controlled"); helpers have `helper: true`. Prompts are short and clear ("Choose a region for 2 Scottish followers.").
Costly questions are asked once: reach, open regions, courts and power are named values; no expression longer than a few lines is repeated.
Randomness only in the setup (bag, region cards).

C3a1, the frame: data of pieces, attributes, seat attributes, named values; setup (section 3) for 2, 3 and 4 seats; turns, passing and the automatic pass (4); playing a card (5.1 to 5.3) with `componentEffect`, whose templates do nothing yet; summoning (5.4, 5.5); power struggles (6); invasion (7), coronation (8), teams of four (9). Tests, one group per section, every rule number in a test name:
- 3: exact numbers per zone for 2, 3 and 4 players, home regions, every region 4 followers, all 54 (or 48) followers accounted for; two seeds differ, one seed repeats.
- 4: all passing leads to one struggle, then the right player goes on and the count starts again; a pass before a struggle does not count after it; an action sets the count to 0; an empty hand passes by itself, and a game where all hands are empty runs to its end without any choice.
- 5: the played card on top of the discard pile, seen by all, the cards below only by the owner; summoning one option per region and faction, never from the supply or a settled region; nobody to summon.
- 6: majority, tie of two, tie of three, empty region, followers to the supply, card turned down.
- 7: third disc ends at once, also in the eighth struggle (A1); most sets; tie by latest action; nobody played (A7).
- 8: every tiebreaker in turn, A8 and A9.
- 9: teams by seat, courts added in an invasion, per player in a coronation, the teammate wins too, A10.

C3a2, the eight action cards (section 10), after C3a1 is committed: support with one template and a faction, assemble, negotiate, manoeuvre, outmanoeuvre, no undoing. Tests: every sentence of 10.1 to 10.6 and A11, A12, A13 with one case where it applies and one where it does not; the strict rule 5.6 judged over the whole board (A6); each card with an empty supply or on a board where nothing is possible; options show one entry per region and faction; 20 random games per number of players to their end with all pieces conserved and exact replay.

Report: every place where the mapping was not followed and why, the named values, the number of steps per second of a random playout for 2 players (a rough figure; `npm run bench` is not run), and what you think will be slow.
All checks: npm test, typecheck, lint. Scratch files to .review/. Nothing of yours still running, no git stash, no commit.
