# Part D: instructions of the user

For the orchestrator only. `design_doc.md` and `authoring_design.md` are the user's; change only what stands here.

## Paper test, in `authoring_design.md`

Same form as the Regicide test: every rule as block wording or data, a kind for each, counts, what did not fit. Games: Yacht dice, Hex, Dice town, The King is Dead. For the cards of Dice town also: which clauses share a template, and which near-identical ones must be told apart (R13, R14).

The eight block rules stay unless a game shows that one fails; then say which and why.

## Other changes in `authoring_design.md`

1. **Up to date:** the opening line (the work is Part E); "Questions for the orchestrator" (all three are answered: one line saying how instead of the section); rows 1.4, 4.3, 9.4 and 10.1, the counts per kind, "What did not fit" and findings 1 to 3, which describe the contract of 24 December; decision 1 and the acceptance test, which name two games where there are now six.
2. **Wording:** "when" stands for moments and for conditions alike ("The players win when …", "[Thing] is [term] when …"). Keep "When" and "After" for moments only and give conditions a word of their own (R2; `ui_design.md` section 6, "Rules that react and rules that hold"). Correct the Regicide rows to match.
3. **A missing pattern: a lasting change.** "You may roll two dice", "Your bread and cup cards earn 1 more", protection until a player's next turn. Add it, say what block shape it has and how long it lasts.
4. **Card text and blocks.** Decision 1 makes the block stack the source, R1 the card text the specification, and `town_mapping.md` point 7 found two copies that can differ. Record: the sentence generated from a card's block stack is the card's text, in the controlled vocabulary; in step 5 the parser must turn that sentence back into the same stack.
5. **Four aids** in "What the designer works with": "Why can't I?", test games after every edit, "This is wrong", replay after a fix.

## `design_doc.md`, only these places

- Opening line and goals: mechanic-level blocks, not visual programming.
- "Cards and effect templates": the block categories and the sentence on unmapped clauses are replaced by what `authoring_design.md` decides.
- "Phases and timing windows": a player's move and entering a phase open when and after windows; changes by effects can be reacted to afterwards only. Add this as a known limit to "Open decisions".
- "User interface": the authoring surfaces of Part E, with a pointer to `ui_design.md`.
- Bots: results and ranks, not ranking alone.
- "Build order": what was built, what Part E builds, and then **bots (step 6) before the card text parser (step 5)**.

## A decision to make and record: turn order

Every game so far keeps a `currentSeat` attribute by hand and passes the turn with effects. Decide whether turn order (the next player, skipping players, another turn, a chosen next player) becomes part of a phase in the contract, and record why or why not.
