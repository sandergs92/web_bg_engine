Task 3.12c: a readable table in Play, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/, authoring_design.md, AGENTS.md, design_doc.md or any other .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.
SIZE: about 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
DONE MEANS: from the repository root `npm test`, `npm run typecheck` and `npm run lint` all pass. Do not commit. Report changed files and test counts.

READ FIRST: design_doc.md "User interface" (hidden components as backs or counts); apps/editor/src/TableCanvas.tsx, tableGeometry.ts, PlayMode.tsx; their tests; apps/editor/src/samples/regicide.json (zones and cards).

CHANGE ONLY: apps/editor/src/TableCanvas.tsx, tableGeometry.ts, PlayMode.tsx, styles.css, their tests; apps/editor/src/samples/regicide.json (only zone shapes, below).

BUILD
- Labels: draw a component by name: the front title of a card, else the definition ID, wrapped to the card's width and clipped to it; for a card also its suit colour when it has no owner is NOT needed: keep it generic, no game-specific drawing. Text size scales with the zoom, at least 9 px.
- Rows, hands and tracks whose components do not fit the zone's width overlap them evenly, so that the last one ends at the zone's edge. Hit testing keeps choosing the one drawn on top.
- Stacks draw at most the top three offsets and a count of all components in the corner, for visible and hidden stacks. A hidden stack or hand is drawn as a card back with its count, not as text over the zone.
- Per-seat zones: when a player is given (Play), the canvas draws only that seat's copy, because all copies share one place. PlayMode lists the copies of the other seats under "Other seats": seat name, zone name, and the count, or the component names when the zone is visible to the viewer or "See everything" is on. Design mode stays as it is.
- regicide.json zone shapes for a 900 x 600 table: hand x20 y480 w860 h100; enemy x20 y150 w120 h110; attack x180 y150 w300 h110; played x520 y150 w360 h110; the piles castle, tavern, discard in the first row; the staging piles kings, queens, jacks, jesterBox, healing small and together at the right end of the first row; jesters x20 y300 w200 h110. No overlaps.

ACCEPTANCE tests: geometry of a fitting and an overflowing row, and hit testing there; stack count; hidden stacks and hands; only the viewer's per-seat copy is drawn and hit; the other seats' list hides names without "See everything"; Design drawing unchanged except labels. `npm run test:browser` passes; report it.
- MovePanel (PlayMode.tsx): when it is this seat's turn and there are no buttons, say "Click or drag a piece on the table." if there are component moves, else "No moves available."; after the end of the game "The game has ended.".
- Move buttons and lists in the sidebar need some space between them (styles.css).
