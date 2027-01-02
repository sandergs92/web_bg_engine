# Interface design

The specification for everything a person sees in `apps/editor`. `design_doc.md` (section **User interface**) sets the rules; this file says how they look and behave. Workers implement it as written. If something is missing here, stop and report it.

The bar: a board game designer takes this for a current product. "The element is present" is not enough.

## 1. Foundations

### Library

- **Mantine 9** (`@mantine/core`, `@mantine/hooks`) for every control, and **`@tabler/icons-react`** for every icon. Both are mature, accessible and themeable. No other UI library.
- No hand-made buttons, selects, checkboxes, inputs, tabs, menus, dialogs or disclosure widgets, and no styling of raw form elements. A raw `<button>`, `<select>`, `<input>`, `<textarea>`, `<details>` or `<ul>` with bullets in `src/` is a defect. One exception: the focus proxies of the canvas (section 4).
- Styles live in CSS modules next to their component and use tokens only. No literal colour or pixel value outside `src/theme/`.
- The editor source never names a sample or one of its IDs outside `src/samples` (`no-sample-names.test.ts`).
- `src/theme/tokens.ts` holds every value below. `theme.ts` turns it into the Mantine theme and CSS variables, `palette.ts` into `tablePalette(scheme)` for the canvas.

### Tokens

Spacing is a 4 px scale: `--s1` 4, `--s2` 8, `--s3` 12, `--s4` 16, `--s5` 24, `--s6` 32. Adjacent controls are at least `--s2` apart, a label is `--s1` above its field, fields are `--s3` apart, groups are `--s5` apart.

Radius: controls 6, panels and zones 10, pills 999. Elevation: `--e0` none, `--e1` a 1 px border as a shadow (`--line` is the same as a CSS border), `--e2` floating bars, `--e3` menus and dialogs.

Type: Inter, bundled with the app (`@fontsource-variable/inter`), so nothing is fetched from elsewhere. The canvas waits for it before it measures text.

| Token | Size / line / weight | Use |
| --- | --- | --- |
| `caption` | 12 / 16 / 500 | Labels of fields, badges, timestamps |
| `body` | 14 / 20 / 400 | Everything by default |
| `strong` | 14 / 20 / 600 | Names, active items |
| `title` | 16 / 24 / 600 | Panel titles, prompt text |
| `headline` | 22 / 28 / 700 | Result of a game, empty states |

Nothing in the interface is smaller than 12 px. What is printed on a card is part of the piece and scales with it; the preview in the tooltip makes it readable.

| Colour | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#F4F5F8` | `#111318` | Behind everything |
| `--surface` | `#FFFFFF` | `#1A1D24` | Bars and panels |
| `--surface-2` | `#F0F1F5` | `#232731` | Hovered rows, wells |
| `--border` | `#D9DCE4` | `#343945` | Dividers, control borders |
| `--text` | `#1B1E27` | `#ECEEF3` | Text |
| `--text-2` | `#5A6072` | `#A4ABBC` | Secondary text |
| `--accent` | `#4453C9` | `#8E9BFF` | Primary action, selection, focus |
| `--on-accent` | `#FFFFFF` | `#11131A` | Text on accent |
| `--legal` | `#0A6F4D` | `#3DD6A0` | Legal pieces and targets |
| `--danger` | `#B3261E` | `#FF8A80` | Errors, losing |
| `--table` | `#DDE3EA` | `#1F252D` | Table surface |
| `--zone` | `#EDF1F5` | `#29303A` | Zone fill |
| `--zone-line` | `#AEB8C5` | `#465160` | Zone outline |

Seat colours, in seat order, each with a readable text colour: indigo `#4453C9`, orange `#B4540A`, teal `#0B7285`, pink `#A61E6B`, green `#2B7A2B`, violet `#6F3CC3`. In the dark theme the same hues are lightened. A seat is never shown by colour alone: its initial or name is always there.

All text pairs meet WCAG AA (4.5:1, or 3:1 from 18 px bold). `palette.test.ts` computes the contrast of every pair in both themes and fails below that.

### Words

- Names only. An internal ID never appears where a name exists, and no engine word appears outside the debug drawer: not "component move", "phase", "host component", "role granted", "derived value", "standing rule", "seat", "Apply". People read "piece", "step", "sits on", "counts as", "named value", "rule", "player".
- No developer notes. Help text says what a setting does for the game, or is left out.
- Sentence case everywhere. No numbers or codes from the rule restatement ("5.1") in names shown to players.

### Accessibility

- Every control is reachable by Tab in reading order, with a 2 px `--accent` focus ring at 2 px offset.
- Icon-only buttons have an `aria-label` and a tooltip.
- The log and the prompt bar are live regions (`polite`).
- With `prefers-reduced-motion`, pieces jump to their place, and nothing pulses.
- State is never shown by colour alone: legal targets also get a thicker outline and a marker, results also get an icon and a word.

## 2. Data that drives the interface

These are project data and general. No component checks which game is running. All are optional.

| Field | Meaning | Default |
| --- | --- | --- |
| `ComponentDefinition.name` | What people call the piece | The card's title, else its type ("Token") |
| `ZoneDefinition.shownInPlay` | `false`: a helper zone, not drawn in Play and not named in the log. `"whenNotEmpty"`: drawn only while something is in it | `true` |
| `DerivedValueDefinition.audience` | `"players"` or `"helper"`; helpers are hidden outside debug | `"players"` |
| `AttributeDefinition.audience` | The same for attributes; changes of helpers are not logged | `"players"` |
| `DerivedValueDefinition.pins` | Where the value is drawn on the table; see below | none |
| `DerivedValueDefinition.highlight` | `true`: the value lists pieces or cells to mark on the table, such as a winning line. `{zoneId}` gives the grid that plain cells belong to | `false` |
| `Scoring.showScores` | Whether scores matter to players | `false` |
| `Scoring.shared` | `true`: all seats share the result, so it is told once | `false` |
| Token `shape` | Adds `cross`, `ring`, `disc`, `square`, `cube`, `cylinder` and `crown` to pawn, meeple and custom | |
| Component state `side` | `"back"`: a card in this state shows its back | `"front"` |
| `CardFace.style` | `{background, accent, pattern}`, pattern `plain`, `lattice`, `stripes`, `dots` or `rays` | plain |
| `CardRegionDefinition.style` | `{size, weight, align, valign, rotate, colorBy}`; `size` in mm | by kind |
| `CardFaceLayoutDefinition.valueStyles` | Per attribute, per value: `{text?, symbol?, color?}`; a region of kind `field` shows the text or symbol, `colorBy` takes the colour | none |

- A **pin** is `{target, label, icon?, outOf?}`. `target` is `{kind:"zone",zoneId}` or `{kind:"component",componentDefinitionId}`. `outOf` names a second derived value, so that a pin can read "12 / 20" with a bar. A per-seat value pins to the matching copy of a per-seat zone.
- **Symbols** are a starter set drawn as vector paths (heart, diamond, club, spade, star, crown, shield, sword, skull, coin, drop, flame, leaf, bolt, wheat, cow, bread, cup, gear, factory, fruit, tower) and every picture of the project. Wherever a built-in symbol can be chosen, a picture can be chosen instead: for a value ("Show values as"), for a symbol on a piece, on the face of a die, and on a pin. No game waits for a new built-in symbol; the set does not grow for a single game.
- **A picture as a symbol** is drawn in the same box, size and place as a built-in one: whole, in its own proportions, centred, never cropped. It keeps its own colours, or, when the picture is marked "In one colour", its shape is filled with the colour a built-in symbol would have there (the value's or region's colour, black or white on a filled band). Faded and turned pieces, small cards, tooltips and the log treat both alike. A picture that is missing or still loading leaves its box empty. People hear the value's or symbol's name, never the file's ID.
- `"helper"` keeps a value out of lists and the log. A pin, a highlight and a value named in a prompt's text are put there on purpose, so they show a helper value as well.
- The size and back of a hidden piece are public, as on a real table. Its name, front and state are not, and zones lying on it are left out. Its grid cell is public in a zone everybody sees (a face-down card keeps its place), and hidden in a zone the player cannot see into.
- A pin, highlight or value follows the visibility of `viewFor`: when the viewer may not know the value, it is not drawn.

## 3. The shell

One screen, no page scrolling, from 1024 × 640 upwards.

### Top bar, 52 px, `--surface`, bottom border

- **Left:** the app mark, then the **project menu**: a subtle button with the project's name and a chevron. It opens a menu with New project…, Samples, Import…, Export, and Rename. With several table layouts, the Layout select follows.
- **Centre:** a segmented control **Design | Play**, each with an icon. It stays exactly centred.
- **Right, in both modes:** undo and redo icon buttons with their shortcut in the tooltip. **In Play also:** Players (a select with the allowed counts, hidden when only one is possible) and New game (a split button; its menu holds "Restart this deal" and "Start from a deal number…"). Then the theme switch and the debug button.
- Loading a project with unsaved edits asks first, in a dialog with Cancel and "Discard and open".

### Debug drawer

One button (bug icon) opens a drawer from the bottom, 280 px, closed by default. It is the only place for: See everything, the complete log, timing windows, helper values, starting from a deal number (the current one is told only while See everything is on, because it gives away the order of every deck), the JSON move box, and raw IDs. When See everything is on, the top bar shows a badge "Seeing everything" that turns it off.

### Errors

An error appears next to its control. A refused move appears in the action bar in words ("That card cannot be played now."). A project that cannot start shows an alert over the canvas with the reason and a link to what caused it.

## 4. The table

The table is one 2D canvas, sharp on high-density screens (`devicePixelRatio`). It fills its area completely; there is no frame and no dead space around it.

### Structure in code

Everything is in `src/table/`. Data flows one way: state → layout (mm) → scene (px) → drawing, hit testing, proxies.

```ts
// layout.ts: where everything lies, in millimetres. No pixels, no camera.
interface Box { x: number; y: number; width: number; height: number }
interface PieceLayout {
  key: string;                    // the component ID, or "back:<zoneId>:<n>" for a hidden piece
  componentId: EntityId | null;   // null for a hidden piece
  zoneId: EntityId; box: Box; face: "front" | "back";
  cell: CellAddress | null;
  back: CardFace | null;          // the back of a hidden card; backs are public, fronts are not
}
interface ZoneLayout {
  zoneId: EntityId; definition: ZoneDefinition; box: Box; polygon: Point[];
  cells: { cell: CellAddress; box: Box }[]; pieces: PieceLayout[]; count: number;
  hidden: boolean;                // the viewer may not see its contents
  tray: boolean;                  // shown in the hand tray, not on the table
}
interface TableLayout { zones: ZoneLayout[]; content: Box }   // drawing order; content: all that is shown
function layoutTable(state: GameState, options: {
  viewer: SeatId | null;          // null in Design: every zone and every seat's copy of the first seat
  view: PlayerView | null;        // null: everything is visible
  play: boolean;                  // applies shownInPlay and the hand tray
}): TableLayout;

// camera.ts
interface Camera { scale: number; x: number; y: number }      // px = mm * scale + offset
interface Insets { top: number; right: number; bottom: number; left: number }
function fitCamera(content: Box, size: Size, insets: Insets): Camera;
function zoomAt(camera: Camera, factor: number, point: Point, fit: Camera): Camera;
function panBy(camera: Camera, dx: number, dy: number): Camera;

// scene.ts: everything to draw, in pixels, in drawing order.
type SceneItem =
  | { kind: "zone"; id: string; zoneId: EntityId; polygon: Point[]; box: Box; tray: boolean }
  | { kind: "cell"; id: string; zoneId: EntityId; cell: CellAddress; box: Box }
  | { kind: "piece"; id: string; piece: PieceLayout; box: Box; tray: boolean }
  | { kind: "label"; id: string; zoneId: EntityId; text: string; full: string; box: Box }
  | { kind: "count"; id: string; zoneId: EntityId; text: string; box: Box }
  | { kind: "pin"; id: string; valueId: EntityId; label: string; text: string; icon: string | null;
      part: number | null; box: Box }                          // part: 0 to 1, for a bar
  | { kind: "mark"; id: string; boxes: Box[]; line: [Point, Point] | null };  // a highlight
interface Scene { items: SceneItem[]; camera: Camera; fit: Camera; tray: Box | null }
function buildScene(input: {
  state: GameState; layout: TableLayout; view: PlayerView | null; viewer: SeatId | null;
  values: Record<string, JsonValue>;                           // derived values, keyed as in PlayerView
  size: Size; insets: Insets; camera: Camera | null;           // null: fit
  measure: (text: string, size: number, bold: boolean) => number;
}): Scene;
function hitTest(scene: Scene, point: Point): SceneItem | null; // topmost piece, else cell, else zone

// draw/index.ts
interface Interaction {
  selected: string | null; hovered: string | null; focused: string | null;
  legalPieces: ReadonlySet<EntityId>;
  legalTargets: readonly { zoneId: EntityId; cell: CellAddress | null }[];
}
function drawScene(context: CanvasRenderingContext2D, scene: Scene, state: GameState,
  interaction: Interaction, palette: TablePalette): void;
```

- One file per kind of item in `draw/`: `card.ts`, `token.ts`, `die.ts`, `board.ts`, `zone.ts`, `label.ts`, `symbols.ts`.
- `motion.ts` moves pieces between two scenes. `TableStage.tsx` holds the canvas, its events, the zoom controls, the tooltip and the focus proxies.
- Zones appear in the state's order, those on a piece after the piece that carries them.

### Camera

- **Fit** is the default: the bounding box of everything drawn, with 24 px margin, scaled to the free area (canvas minus docked bars) and centred. It refits when the window or the content changes, until the person zooms or pans.
- The fitted table never touches the zoom controls: when it would, it moves up above them.
- **Zoom controls** float bottom left: zoom out, percentage, zoom in, fit. Wheel zooms at the cursor, dragging empty table pans, `0` fits, `+` and `-` zoom. Range 25% to 400% of fit.

### Labels

- Labels are drawn at 12 to 14 px on screen at every zoom, never scaled with the table.
- A zone's name sits in its own strip above the zone, never over its contents. A count is a pill at the zone's top right, on the same strip.
- A label too wide for its place ends in an ellipsis and shows in full in a tooltip on hover or focus. It never wraps inside a word, never clips and never overlaps another label. If two strips would collide, the lower-priority one is hidden and left to the tooltip.
- `scene.test.ts` checks for every sample, seat count and both screen sizes: no two label frames intersect, and no label intersects a piece of another zone.

### Pieces

- **Cards:** rounded corners (3 mm), a thin edge, a soft shadow, and the designed face from the card layout. Below 48 px wide a card shows only its index: its first text field (else its title) and its first symbol. A filled region keeps its place and colour, so that the colour of a small card can still be seen. A back uses the back face's style. A stack shows up to three edges and its count.
- **Tokens:** the shape in the token's colour with a darker edge. `cross` and `ring` are strokes, 18% of the size wide, with round ends. `cube` has a light top and a dark side.
- **Dice:** a rounded square with pips for 1 to 6, else the face's text or icon.
- **Boards:** the image, or a plain surface with the name when there is none.
- Nothing is ever drawn as a blank box with a caption.

### Grids

- **Six-sided cells** (`grid.cells: "hex"`) stand with a corner at the top and share their edges; the whole board is as large as fits the zone, all cells equally large and regular, centred. Missing cells are not drawn; the zone's own frame is left out, so that only the board shows.
- Cells have a fill a little lighter than the table and a 1 px edge; a square grid looks as before.
- **Coloured sides** (`sides`): a band along the outer edge of the first or last row or column, 8% of a cell's size, following the edges of the cells. A corner cell that belongs to two sides shows each colour on its half.
- **Names of cells** (`cellNames`): letters or numbers at 12 px along the left and bottom edge, outside the bands, following the slant of the board. Too small to read below 20 px per cell: then only every second one. Everywhere a cell is mentioned it is called by its name ("D4"), otherwise "row 4, column 4".
- **Pieces in cells** are centred and at most 80% of the cell's inner circle. Several pieces show the top one and their number.
- **Targets** fill the cell itself, in its shape, and only the cell's own area reacts to the pointer. A highlighted chain gets an outline around each piece; a line is drawn only when the cells form a straight line.
- **Keyboard:** with a target focused, the arrow keys go to the neighbour in that direction; in a six-sided grid up and down go to the right one of the two cells above and the left one below, and with Shift to the other.

### Many cards and other players

- **Zones of the other players** (`otherPlaces`): each copy fills its place, with its player's badge and name in the label ("2 Player 2's town"). The pieces of a row, group or hand break into lines there, in the largest size at which all fit, never larger than in the own zone. The size goes in steps (full height of the place, then 4/5, 2/3, 1/2, 2/5, 1/3 …), so that it does not change with every piece. Values pinned to such a zone stand in its label strip, right of the name, and always win over the number of pieces; a long name is shortened first. Grids, tracks and free shapes are scaled as a whole. The places are filled in seat order from the player who looks, so the next player always sits in the first place; when the view changes the zones change places without a movement. A place without a player stays empty and invisible. The own zone keeps its place and full size. Pieces in the zones of others react to hover, tooltips and choices like all others.
- **A pile with an open top** (`topVisible`): the top piece is drawn with its front, the pile's edges and number as always; the owner sees the whole pile in a list when clicking it ("Look through"), all others only the top. The list is a popover with the cards in order, newest first. Every move of a card in the pile can be made from its row: choosing the row picks the card up for a place on the table or ticks it in a choice of several; other moves are small buttons below its name. A face-down piece shows its back and no name.
- **Regions of a map** (free shapes as zones): the name stands inside the shape, at the widest place of its upper third, in `--text-2` with a thin halo in the region's colour, never on a border or a neighbour. Pieces use the room: piles of equal pieces side by side in one or two lines around the middle of the shape, all in the same size, as large as fits, at most 1.6 times their size in millimetres and at least 22 px high at 1440 by 900 (18 px at 1024 by 768); only when they do not fit do they overlap by up to a third. A pile's number stands at the lower right of the figure on a badge of its own, in 12 px or larger; it covers at most a quarter of the figure and hangs out over its corner for the rest. The room a pile needs includes the badge. A zone's total count is left out when its piles show their numbers. A disc or other single piece of another kind stands apart, below the piles; alone in a region it takes the middle and twice the room. In the dark theme pieces get a thin light edge.
- **Equal pieces on one pile** (`stackEqual`): pieces with the same definition and state lie on one pile with a number badge ("3") at the top right of the top piece, two edges showing beneath. The row then has one place per kind, in the order in which the first of each kind came. A choice marks the pile; clicking takes the top piece. When several of a pile can be chosen, each click chooses one more and the badge reads "2 of 3". Moving pieces fly to and from the pile.
- **A cell with several pieces** shows the top one with the same number badge.
- **Looks of a state** (`look`): *faded*: the piece at 45% colour on a lighter paper, text at 4.5:1 contrast at least, with a dashed edge, so that it reads as "not there yet" and never as disabled by the interface. *Turned*: a quarter turn clockwise; its place in a row is as wide as the piece is high. The name of the state stands in the tooltip.
- **Card text from the card's rules:** a text region without text of its own shows the texts of the card's clauses, one paragraph each, in the largest size that fits its region, never larger than the card's name; when it would be smaller than 9 px on screen it is left out and the tooltip shows it.
- **Tooltip of a card:** name, text, the values players may see, the state. It appears beside the card, never over it.

### Interaction states

| State | Look |
| --- | --- |
| Hover (can be used) | Lifts 4 px with a larger shadow, pointer cursor |
| Legal piece | 2 px `--legal` outline, and the piece is at full strength while other pieces of the hand are dimmed to 60% |
| Selected | 3 px `--accent` outline, lifted 10 px |
| Legal target | Zone or cell filled with `--legal` at 14%, 2 px outline, a small ring marker in the middle |
| Quiet target | A place that answers without picking a piece up: only the ring marker, fill and outline under the pointer or with focus |
| Target under the pointer | The fill rises to 28% |
| Highlighted (`highlight`) | 4 px `--legal` outline and a line through the cells when they form a straight line |
| Focus | 2 px `--accent` ring at 2 px offset |

- **Click** a legal piece to select it. If it has exactly one place to go, the first click plays it when the piece is in the hand or the prompt asks for it; otherwise click the target. Click a legal cell without a selection when only one kind of piece can go there. Escape clears the selection.
- **Drag** shows the real piece at 85% strength under the pointer, and a snap preview in the target it would land in. Dropping anywhere else returns it with a short movement.
- **Movement:** a piece that changes place travels there in 260 ms (ease-out), cards turning over halfway when their side changes. Several pieces start 40 ms apart, at most 600 ms in all. A new move finishes running movements at once.
- **Focus proxies:** every usable piece, target and cell has a transparent `<button>` over it with a full name ("Play 4 of Spades", "Row 2, column 3"), so the table works with Tab, arrows and Enter, and with a screen reader. They do not take pointer events.

## 5. Play

From top to bottom, all inside the canvas area:

1. **Status bar**, floating top centre: whose turn it is ("Player 2's turn" with the seat's colour and initial), the step ("Play or yield"; left out when it is the turn itself), and the turn number in secondary text. For a fixed viewer who is to act it reads "Your turn"; while the view follows whoever's turn it is, it always gives the name.
2. **Seat strip**, floating top left, one chip per seat: initial, name, number of cards in hand, player-facing per-seat values. The active seat has a filled chip and a "to act" marker; the viewed seat has an eye icon. Clicking a chip views that seat; a menu on the strip offers "Follow whoever's turn it is" (on by default) .
3. **The table**, fitted to the space between the bars.
4. **Action bar**, docked above the hand: the prompt or the instruction on the left ("Discard a card. 7 damage left to cover."), its buttons on the right. The main option is filled, the others are outlined, declining is subtle and last. It is always in the same place, with a fixed height of 56 px, so the table does not jump. When someone else must act it says so ("Waiting for Player 1").
5. **Hand tray**, docked at the bottom: the viewed seat's zones of type `hand`, titled "Player 2's hand" or "Your hand". Cards stand side by side, overlapping when needed, at least 96 px high at 1440 × 900. The tray is drawn by the canvas, so cards can be dragged from it.

**Prompts about pieces** are answered on the pieces: they are highlighted and one click answers. Chosen pieces get a check-mark badge; the choice label remains in the action bar and in the accessible name. An option goes to the action bar only when no single piece, zone or cell on the screen stands for it. Options that name a hidden or off-table piece are drawn as cards in a pop-up row above the action bar.

**Right panel**, 320 px (280 px below 1200 px), collapsible to a rail. Tabs:

- **Log**: a timeline that scrolls inside the panel and stays at the newest entry unless scrolled up.
- **Table**: player-facing named values that are not pinned, per-seat player values in a small table, and the scoreboard when `showScores` is true. Hide the tab when there is nothing to show.
- **Rules**: the project's rulebook text.

**Log.** Grouped by turn ("Turn 5 · Player 2"), newest at the bottom. The first line of a move has the seat's initial in `--text`; its consequences are indented without an avatar in `--text-2`, beside a thin vertical rule. Turn headings stick while scrolling back and stay in flow at the newest position so they do not cover text. Examples: "Player 2 played the 4 of Spades.", "Damage 0 of 30 · Attack 15 · Immune to clubs", "Jack of Spades: Enemy → Tavern deck", "10 cards: Discard pile → Tavern deck". Zone names take no article; a player's own hand is "Player 2's hand". Movements of one move between the same two zones are one line; passing through a helper zone is left out and only the net movement is told. Details open under a line on click. Windows, rule checks, queued effects, step changes and helper values appear only with the debug drawer's complete log. No entry numbers.

**End of a game.** The action bar grows into a summary: an icon and a headline ("Player 1 wins", "Draw", "You won together", "You lost together"), the reason, one entry per player in the order of the places (place, badge, name, a trophy for the first, score when scores matter), the word "win", "draw" or "loss" only when the places do not already say it, and the buttons "New game" and "Restart this deal". The table stays visible, with highlights such as the winning line.

## 6. Design

Three columns: the tree (264 px), the work area, the inspector (320 px). Both side panels collapse to a rail below 1200 px. Everything a person needs to give a game the finish of the samples is here; nothing is reachable only through JSON.

### The work area and its surfaces

The work area shows one **surface** at a time. A bar of 40 px on top of it holds the surfaces as tabs with icons; the tree and the inspector stay where they are.

| Surface | Holds | Built in |
| --- | --- | --- |
| Table | The table with its zones and starting pieces | Part B |
| Pieces | The sheet: one row per piece, one column per attribute | Part B |
| Card faces | One card face, large, with its regions | Part B |
| Turns | The outline of rounds, turns and steps | Part E |
| Rules | The block workspaces and the rulebook view | Part E |
| Values | Named values, tables, scoring | Part E |
| Scenarios | "Given, when, then" cases | Part E |

- A surface is one entry in `src/design/surfaces.ts`: `{ kind, label, icon, Main, Inspector, accepts(selection) }`. Adding one changes nothing else. A tab appears only when its surface exists.
- There is one **selection** for the whole of Design: the project, a piece (or several), a placed piece, a zone, a table layout, a card face or a region of it. The tree, the work area and the inspector show the same one. Part E adds kinds.
- Selecting something in the tree that the current surface cannot show opens the surface that can (`accepts`); a zone selected on Pieces opens Table. The last selection and camera of each surface are kept.
- The right end of the bar belongs to the surface: tools (Table: select, draw a zone, draw a free shape), whose copy of a per-player zone is shown ("Player 1's zones"), or front and back (Card faces).

### Table layouts

A project with several table layouts, such as one per number of players, shows a **Layout** select in the top bar, right of the project menu, in both modes. It is one choice: Design edits the chosen layout, and Play plays it. Changing it in Play starts that layout with the same deal number. With one layout the select is hidden. Layouts are added, renamed, duplicated and deleted in the tree.

### The tree

A search field, then groups with an icon, a count and an add button: **Pieces** (cards, tokens, dice, boards), **Zones**, **Table layouts**, **Card faces**. Rows show the kind's icon and the name. Pieces that share a card face fold into one row ("Number card, 40 cards"). Rows have a menu with Rename, Duplicate and Delete. Deleting something in use says where it is used and asks. A piece is dragged from the tree onto the table to place it. Adding opens a menu of kinds with a picture and one line of explanation, creates the item with a sensible name and size, and selects it.

### The inspector

A title with icon and editable name, then groups of fields. Labels above fields, numbers with their unit, pairs side by side.

- Every edit applies at once and shows on the canvas while typing. There are no Apply or Reset buttons. Typing in one field is one undo step, until the field is left or 600 ms pass.
- An impossible value stays in its field with the reason under it in plain words, and the project keeps the last good value.
- Several selected pieces show their common values; differing ones read "Mixed", and an edit goes to all of them.
- **Advanced**, closed by default, holds: internal IDs, what a zone counts as, connections between zones that depend on a value, effect links of symbols, supply limits, attributes of type JSON.

### Where every presentation field is edited

Fields of `rule_contract.md` section 7, in the words of the interface. Part B covers what a thing looks like; Part E covers what the game says.

| Field | In the editor | Part |
| --- | --- | --- |
| Component `name` | The title of the inspector; first column of the sheet | B |
| Token `shape`, `color`, `customShape` | Piece › Look: a grid of pictures, a colour; free shape drawn by points | B |
| Board, card and back images | Piece › Look, sheet column Picture: import or choose from the project's pictures | B |
| `CardFace.style` | Card faces › Paper: colour, second colour, pattern, for all cards with this face; one card can differ (Piece › Look) | B |
| Card regions, `CardRegionDefinition.style` | Card faces: drawn and moved on the face; Region: what it shows, text size, bold, position, upside down, colour | B |
| `valueStyles`, `colorBy` | Region › "Show values as": one row per value that occurs, with text, symbol or picture, and colour | B |
| `IconDefinition.picture` | Piece › Symbols: the symbol chooser | B |
| `ProjectAsset.oneColour` | Symbol chooser, menu of a picture: "In one colour" | B |
| `ComponentStateDefinition.side` | Piece › Sides and states: "Shows its front / back" | B |
| `grid.cells`, `grid.missing` | Zone › Cells: shape, outline, leave out cells | B |
| `ZoneDefinition.sides`, `cellNames` | Zone › Cells: Sides, Names of the cells | B |
| `topVisible` | Zone › Who sees it: for a pile "Everybody sees the top piece" | B |
| `otherPlaces` | Zone › Other players' copies; the ghosts on the table | B |
| `stackEqual` | Zone › Holds: "Equal pieces on one pile" | B |
| `ComponentStateDefinition.look` | Piece › Sides and states: "Looks: normal / faded / turned", three small pictures | B |
| Card text from clauses | Region › Text: "From the card's rules" when empty; own text wins | B |
| `ZoneDefinition.shownInPlay` | Zone › In play: "On the table: always / only when something is in it / never (a helper)" | B |
| `Project.sheets` | Score sheets › place, size, in play, rows and actions | B |
| `audience` of a piece's attribute | Sheet, column menu: "Players see this" | B |
| `audience` of game and player attributes | Trackers: "Players see this" | E |
| `audience`, `pins`, `highlight` of a named value | Named value › Show: in the Table tab, on a zone or piece, out of another value, marked on the table | E |
| `showScores`, `shared` | Scoring: "Scores matter", "Everybody wins or loses together" | E |
| Labels of moves, `{field}` | The button's text on the action's block | E |
| Prompt texts, `{valueId}` | The question's text on its block, named values picked from a list | E |
| `reference` | "Rule" field of a block, step or value | E |

### Defaults

A project without any presentation data plays with the same finish. Nobody has to open Card faces to get a decent card.

- **Card without regions:** an automatic face: the name in bold at the top, the first number or short text attribute large in the middle, others as "Rank 7" lines at the bottom. A value that is the name of a symbol (heart, hearts, sword, …) is drawn as that symbol; hearts and diamonds in red.
- **Region without style:** text size from the region's height, titles bold, values centred.
- **Back without style:** a lattice in indigo; the second card face's cards get teal, and so on, so that two decks differ.
- **Token without appearance:** a disc; colours follow the seat colours in the order of the tree.
- **Board without image:** a plain surface with soft shadow.
- **No rules yet:** Play is free play. The status bar says "Free play", the action bar "Move any piece.". Any piece can be dragged, the top card of a hidden pile can be drawn or dragged, and a pile's tooltip has a Shuffle button.

### Table surface

- **Select** by click; Shift adds. A selected zone has eight handles (corners and edges), 10 px with a 20 px hit area, a size badge while resizing. Moving or resizing shows alignment guides to the edges and centres of other zones and the table, and snaps within 6 px. Arrow keys move by one grid step, with Shift by 1 mm. Escape cancels, Delete removes, mod+D duplicates.
- After a drag the camera stays where it was; it refits only with Fit, when another project or table layout is opened, or when the work area changes size and the user has not zoomed or panned.
- **Draw a zone:** the tool, then drag a rectangle. The new zone is a row named "Zone 1" with its name ready to be typed. A click without dragging makes one of card size.
- **Draw a free shape:** click point by point; clicking the first point, or Enter, closes it. A selected free shape shows its points: drag to move, click the middle of an edge to add one, Delete removes the selected one (at least three stay).
- **Zone › Holds:** pile, row, group, grid (rows and columns), track or hand, each with a picture. **Zone › Who sees it:** everybody, its player, nobody. **Per player** makes a copy for each. **Borders:** neighbouring zones, picked from a list or by clicking them.
- **A grid's cells:** Zone › Cells: "Square / Six-sided", rows and columns. For six-sided cells an **Outline**: slanted board, triangle, hexagon, rectangle; choosing one leaves out the cells that do not belong to it. **Leave out cells** is a mode: a click on a cell takes it away or brings it back, left-out cells are dotted while it is on, Escape or Done ends it. **Sides:** four colours, each may be empty. **Names of the cells:** none, or letters and numbers, which of them runs along the rows, and from the top or from the bottom. Six-sided cells stay regular when the zone is resized; the cells of a square grid divide the zone evenly, as wide and high as it makes them, so that cards fit.
- **Zones that a table layout leaves out:** a zone's menu has "Not in this layout". It then stands in the tree in grey under "In other layouts", with "Bring back". Deleting a zone that several layouts use asks first and names them.
- **The same zone of the other players:** Zone › Other players' copies: "Not on the table" or "On the table". When on, one ghost per further player appears on the table, with a dashed outline and "Next player", "Player after that", "Third player after"; each is moved and resized like a zone and belongs to its zone (moving the zone leaves them). As many are drawn as the largest number of players needs. New ones are placed above the zone in a row at half size, where there is room.
- **Equal pieces on one pile:** a switch in Zone › Holds, for rows, groups and hands.
- **Starting pieces:** dragging from the tree places one; Zone › Starts with lists pieces and their number with plus and minus; a placed piece can be dragged to another zone or cell. Pressing a piece drags it, while pressing free space in a zone drags the zone. With Alt, or when the zone is already selected, a piece as large as its zone drags the zone instead.
- **Score sheets:** select one in the tree or on the table, move and resize it with the same
  handles and keyboard as a zone, and edit its rows in the inspector. A new sheet starts with
  one heading and three lines; a row without a value or attribute is drawn with its label only.

### Pieces surface: the sheet

- A switch Cards | Tokens | Dice | Boards. One row per piece, sticky first column with a small drawing and the name, then Copies, Starts in, Face (cards), Picture, Text, and one column per attribute.
- Cells are edited in place: arrows move, Enter or typing edits, Tab goes right, Escape cancels, Delete empties. Selected cells can be copied and pasted.
- **Paste** from a spreadsheet fills from the active cell. When the first row holds column names they are matched and not pasted as data. Rows beyond the last create new pieces, unknown columns become new attributes. One paste is one undo step; what could not be read is listed with its cell and stays out.
- A column's menu: rename, kind (text, number, yes or no), "Players see this", move, delete. A plus at the end adds one.
- Copies and Starts in belong to the chosen table layout. Double-clicking the small drawing opens the card's face.

### Card faces surface

- One face at up to 560 px high, drawn with real data of a card that uses it; arrows step through those cards. A line below says how many cards use it.
- A row of buttons adds a region: Name, Text, Picture, Symbol, Value. Regions are selected, moved and resized with the same handles, guides and keys as zones, with 0.5 mm steps. Dragging is the usual way; the inspector has the exact numbers as well.
- The inspector shows the region: what it shows, position and size (four numbers in mm, as for a zone), text size with a slider, bold, left / centre / right, top / middle / bottom, upside down, colour (fixed, or "by" an attribute), "Fill the region" (a band or a corner in that colour, its text black or white), and for a value "Show values as".

### Pictures

PNG, JPEG, WebP or SVG, chosen from a file or dropped on the piece. A picture larger than 2048 px or 1 MB is made smaller. Pictures are stored in the project (`Project.assets`), so Export holds them; one picture can be used by many pieces. Pictures nothing uses are removed on export; use as a symbol counts.

**The symbol chooser** is one control, the same everywhere a symbol is chosen: a popover with two groups, "Symbols" (the starter set) and "Your pictures" (all pictures of the project as 28 px thumbnails with their names as tooltips, and "Add picture…", which also takes a dropped file). A picture's menu has "In one colour", previewed at once, and "Rename". Arrow keys move through both groups, Enter chooses.

### Saving

The project, its undo history of this visit excepted, the chosen layout and the running game are saved in the browser (IndexedDB) within a second after a change, and are there again after a reload. The project menu says "Saved in this browser". If saving fails, for example in a private window, a notice says so and suggests Export.

### Rules that react and rules that hold (Part E)

Misreading these two is the most common mistake in tools with if-then rules. So they never look or sound alike:

- **A reaction** happens once, at a moment: "When a card is played, …", "After a turn ends, …". It opens with *When* or *After*, has the shape with a pointed left edge, the colour of moments, and a clock icon.
- **A standing rule** holds as long as something is true: "As long as …" for a lasting change, "The players lose if …" for an outcome. It never opens with *When* or *After*, has a frame around its content, another colour, and a pause-like icon of two bars.
- The two stand in different drawers of the toolbox and in different sections of a step, and the sentence in the rulebook view keeps the same opening words. Colour is never the only difference.

### New project

On the first visit, and from the project menu, a dialog offers **Empty table**, **Card game** (52 cards, draw pile, discard pile, a hand per player) and **Board game** (a board with a grid, two colours of pieces, a supply per player), and below them the samples. Everything in a template has a real name.

## 7. Checks for every interface task

1. Screenshots at 1440 × 900 and 1024 × 768 in both themes, for each screen the task touches: `npm run shots --workspace @web-bg/editor` writes them to `apps/editor/screenshots/`.
2. `no-ids.spec.ts` opens every sample in Play and in Design (Advanced closed) and fails when visible text or an accessible name contains an ID of the project that is not also a name.
3. No page scrolling, no element cut off, no horizontal scrollbar in a panel.
4. Unit, browser and lint checks pass.
