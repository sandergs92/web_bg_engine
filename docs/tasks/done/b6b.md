Task B6b: `src/table/TableStage.tsx`: the table on the screen. First read docs/tasks/common.md.

Read ui_design.md section 4 completely, src/table/scene.ts, camera.ts, draw/index.ts.

```tsx
interface TableStageProps {
  state: GameState; view: PlayerView | null; viewer: SeatId | null; play: boolean;
  values: Record<string, JsonValue>;
  insets: Insets;                                   // room taken by docked bars
  interaction: Omit<Interaction, "hovered" | "focused">;
  names: { piece(id: EntityId): string; zone(id: EntityId): string };   // for tooltip and proxies
  describe?(item: SceneItem): string | null;        // what clicking does, "Play 4 of Spades"; null: not usable
  onPiece?(id: EntityId): void;
  onPlace?(zoneId: EntityId, cell: CellAddress | null): void;
  onDrop?(id: EntityId, zoneId: EntityId, cell: CellAddress | null): void;
  onClear?(): void;                                 // Escape or a click on nothing
}
```
- A container that fills its parent, a canvas sized with a ResizeObserver and `devicePixelRatio`, redrawn with requestAnimationFrame only when something changed. The colour scheme comes from Mantine's useComputedColorScheme and tablePalette.
- Camera state: null means fit. Wheel zooms at the cursor (non-passive listener), dragging empty table with the primary or middle button pans, two-finger scroll with ctrlKey zooms. Keys when the stage has focus: `0` fit, `+`/`=` and `-` zoom at the centre. Zoom controls bottom left above the tray, a Mantine ActionIcon.Group: zoom out, percentage (100% is fit), zoom in, fit; with aria-labels and tooltips. They must not cover the tray.
- Pointer: hover sets the hovered item (pointer cursor when `describe` gives text). A press that moves less than 4 px is a click: a piece calls onPiece, a cell or zone calls onPlace, nothing calls onClear. A press on a usable source piece that moves further is a drag: the piece is drawn at 85% under the pointer, the target under the pointer is highlighted, releasing over a legal target calls onDrop, elsewhere the piece goes back. `interaction.legalTargets` for a dragged piece: call `onPiece`-independent prop `targetsFor?(id: EntityId)` (add it) to know its targets.
- Tooltip: Mantine Tooltip.Floating or a positioned Paper after 400 ms over a piece, a shortened label or a zone: the full name. For a card also a large preview (240 px high) drawn with drawCard when the card is smaller than 110 px on screen.
- Focus proxies: for every item for which `describe` returns text, a transparent `<button>` positioned over it (the one allowed raw element), `aria-label` = that text, `pointer-events: none`, in reading order; focusing one sets `focused`; Enter and Space do what a click does. Arrow keys move between proxies (roving tabindex: one Tab stop for the table).
- The canvas has role "img" and the label "Game table".
- `window.__tableScene` is set only in development builds (import.meta.env.DEV): a function that returns the current scene, for the browser tests to find where things are. It must contain only what the scene contains, so nothing hidden.
- `prefers-reduced-motion` is prepared for, movement itself is the next task.

Make `apps/editor/dev/stage.html` with a Regicide and a tic-tac-toe stage for two seats that uses readChoices from src/play/choices.ts, so that it can be tried in a browser: clicking plays moves.
Tests: test/table-stage.test.tsx (server rendering: proxies, labels, no hidden names); test-browser/stage.spec.ts against the dev page: hover, click, drag to a target, drag elsewhere, wheel zoom and the controls, keyboard only play of one tic-tac-toe move, no hidden card name in the page's HTML.
- Images: card.ts and board.ts each load images and repaint themselves when one arrives, with the input of an old frame. Replace that by one `src/table/draw/images.ts`: `getImage(url): HTMLImageElement | null` with a shared cache (a failed image stays null), and `onImageLoaded(listener): () => void`. Drawing never repaints by itself; TableStage subscribes and draws the current scene again.
