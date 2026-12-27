Task B6c: movement: `src/table/motion.ts`, used by TableStage. First read docs/tasks/common.md and ui_design.md section 4 ("Interaction states", "Movement").

```ts
interface Motion { start: number; items: readonly { id: string; from: Box; to: Box; delay: number; turn: boolean; item: PieceItem }[]; end: number }
function planMotion(before: Scene, after: Scene, now: number): Motion | null;
function sceneAt(after: Scene, motion: Motion, now: number): { scene: Scene; moving: readonly { item: PieceItem; box: Box; turn: number }[] };
```
- A piece that is in both scenes (same item id) and whose zone changed, or that moved more than 4 px within its zone, travels from its old box to its new one in 260 ms with an ease-out curve. When its zone changed it is drawn above everything else while it moves; size changes along the way. `turn` is true when its face changes: its width shrinks to 0 at the middle and grows again with the other face.
- A visible piece that appears from a hidden zone, or disappears into one: when exactly one zone that is hidden in `before` lost pieces (its count went down) it starts from the top of that pile as a back and turns over; the other way round for a piece that vanishes into a hidden pile whose count rose. When the origin is not clear it fades in over 160 ms at its place. Never guess an identity for a hidden piece: backs that move between two hidden zones are not animated.
- Several pieces start 40 ms apart in the order of the scene, at most 600 ms for all together (shrink the steps).
- A camera or size change is not a movement: compare positions in table millimetres (toWorld with each scene's camera), except for tray pieces.
- TableStage: when the state changes, plan the motion from the last drawn scene; a new change finishes a running motion at once; hit testing and proxies always use the final scene; with prefers-reduced-motion (Mantine useReducedMotion) nothing moves.
- Dropping a dragged piece on nothing moves it back from the pointer; dropping it on its target starts the movement from the pointer's position, not from its old place.

Tests: test/table-motion.test.ts: each rule above with small scenes, times and orders; the plan of a Regicide draw from the deck for the drawing seat and for the other seat (no identity); reduced motion. Extend test-browser/stage.spec.ts: after a click the piece reaches its place, and a second click during the movement still works.

Before the movement, tidy up TableStage.tsx (763 lines): split it without changing behaviour into `src/table/stage/`: useStageSize.ts, useCamera.ts (wheel, pan, zoom, keys), useStagePointer.ts (press, click, drag), StageProxies.tsx, ZoomControls.tsx, StageTooltip.tsx with CardPreview, and a TableStage.tsx that puts them together in under 250 lines. Then fix what the orchestrator saw:
1. The zoom percentage is clipped ("00%"): give it room for "100%" to "1600%" in 13 px.
2. Quiet targets: targets that answer without a picked-up piece (choices.targetMoves while nothing is selected or dragged) show only the small ring marker; fill and outline appear under the pointer or with focus. Targets of a selected or dragged piece keep fill and outline. Add `quietTargets?: boolean` to Interaction.
3. Pins that do not fit the height of their zone continue in a second column to the right (src/table/pins.ts), and only when that does not fit either go below the zone.
4. The card preview stands 12 px above the lifted card and never covers it; when there is no room above it goes beside the card.
5. A hidden zone's name and number of pieces are public: hovering it shows its name and count ("Castle deck, 11 cards" when all are cards, else "11 pieces"), and when `describe` gives text for a hidden zone (a choice that names the zone) it can be clicked and has a proxy. Hidden pieces themselves stay without name.
