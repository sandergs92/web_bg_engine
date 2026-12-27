Task B5a: drawing cards: `src/table/draw/symbols.ts` and `src/table/draw/card.ts`.

Repository: /home/sanderg/Projects/web_bg_engine, app in apps/editor. Read AGENTS.md (rules for every agent), context.md, ui_design.md sections 1, 2 and 4 ("Pieces"), rule_contract.md section 7, src/theme/palette.ts, and the types CardFace, CardRegionDefinition, CardFaceLayoutDefinition in packages/engine/src/types.ts.

symbols.ts: `drawSymbol(context, name: SymbolName, box, color)`: the 14 symbols of SYMBOL_NAMES as filled vector paths in a unit square (heart, diamond, club and spade must look like proper card suits: symmetrical, with a stem on club and spade; draw them with curves). `isSymbol(name)`.

card.ts:
- `drawCard(context, {definition, attributes, cardLayouts, side, box, palette, showIcons?})` draws one card into a pixel box. `attributes` are the component's own current attribute values by definition ID.
- Body: corner radius 3 mm in the card's scale (min 3 px), fill from the face's `style.background` (default white; a card looks the same in both themes), a 1 px edge of rgba(0,0,0,.25) and a soft shadow (blur 4, offset 1).
- `style.pattern` with `style.accent`: plain draws nothing; lattice: crossing diagonal lines inside a frame; stripes, dots, rays likewise. Patterns are clipped to an inner frame 3.5 mm from the edge with a 0.6 mm accent outline. Meant for backs, but allowed on fronts.
- Regions, in order, each clipped to its rectangle in mm from the card's top left: title and text (from the face), image (when it is a URL that loads; otherwise nothing), icon (the icon's symbol when its name is a symbol, else its name as text), field (the face's `fields` entry of the attribute, else the component's attribute value; shown through `valueStyles`: `symbol` wins over `text`, else the plain value). Style: size in mm (default title 6, text 3.6, field 6), weight, align, valign, rotate 180 about the region's centre, colour from `colorBy` through valueStyles, default #1B1E27.
- Text wraps between words only; a line that is still too wide is made smaller down to 60%, then cut with "…". Text that would be smaller than 7 px on screen is not drawn, except field and title regions.
- Small cards: below 48 px wide draw only the regions of kind field and title whose size is the largest among their kind, scaled so that the text is at least 11 px, placed at the card's top left; a symbol beside it when there is one.
- `cardName(definition)`: `name`, else the front title, else "Card".

Tests: test/draw-card.test.ts with a recording fake context (a Proxy that logs calls and property writes; put it in test/fakeContext.ts for later tasks). Check: colours from colorBy, symbol instead of text, rotation, no word broken in the middle, ellipsis, the small-card rule, back side uses the back face, unknown value falls back to plain text, nothing drawn outside the card's box (record the text positions).
Then a visual check: `apps/editor/test-browser/visual/cards.html` is not wanted; instead add a small page only for development: `apps/editor/dev/pieces.html` with `dev/pieces.ts` that draws a gallery on one canvas: a fan of Regicide-like cards built in that file (rank at top left and bottom right turned 180°, large suit symbol in the middle, red #C2272D for hearts and diamonds, near black for clubs and spades), a king, a joker, backs with every pattern, each at 150, 90 and 40 px width, in both themes. Save a screenshot of it with Playwright to /tmp/pieces.png and look at it yourself: fix what looks wrong (overlapping text, off-centre symbols, ugly suit shapes).

Size: about 320 lines of source without tests and the gallery. Strict TypeScript, no `any`. Do not compact: one statement per line, at most 100 characters per line, format new files with `npx prettier@3 --print-width 100 --write`.
Acceptance from the root: `npm test`, `npm run typecheck`, `npm run lint`. Do not commit. Report what you saw in the screenshot.
