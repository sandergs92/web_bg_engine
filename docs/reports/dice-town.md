# Dice town: what it took

The game is project data, not game-specific engine or editor code. The rules are in
`apps/editor/src/samples/town-rules.json`; the table is built in Design by
`test-browser/design-acceptance-town.ts` and written to `samples/town.json` by
`npm run sample:town`. The browser equality test rebuilds the table and compares
the complete export.

## Contract additions

Each addition also serves another game or a common mechanic, named in
`example_rulebooks/town_mapping.md`.

| Addition | What for |
| --- | --- |
| `zoneSeat {zoneId}` | Whose town or landmark row a piece belongs to; also courts and discard piles in The King is Dead and Sealed letters |
| `trigger.order` as an expression and `trigger.equalOrder: "ask" \| "any"` | Red, blue/green and purple income order, and reactions in turn order or initiative in other games |
| `distinct {of,by}` | One option per kind of card or effect; also The King is Dead |
| `ZoneDefinition.otherPlaces` | All players' towns at once; also courts and discard piles in The King is Dead |
| `ZoneDefinition.stackEqual` | Equal cards on one pile; also followers and deck-building supplies |
| `ComponentStateDefinition.look` | Under-construction and turned pieces; also spent cards and cards turned sideways |
| Card text from clauses | One source for card text; also every game with card text and Regicide |
| A count on a grid cell's pile | Card markets and stacks on board cells, as in draughts |
| `CardRegionStyle.fill` and `color` | Coloured bands and contrasting text on card faces |
| Additional symbol names | Wheat, cow, bread, cup, gear, factory, fruit and tower on the town cards ; they had no second use, so symbols were made general: any picture of the project can be one, and the town cards with pictures look the same pixel by pixel |

The window work is an implementation optimization, not another rule: component
references are indexed by project, a collection has one derived-value memo, and
leading source-independent condition parts are asked once. Project-definition
identity is checked before reusing a reference cache.

## Changes to the interface

- `src/table`: stepped arrangement of other players' copies, label-strip pins,
  compact cards and bands, clause text fitting, faded-band contrast, pile badges,
  equal piles, cell counts, opaque hidden-piece keys, and the table scene/layout.
- `src/play`: redacted story text, front-aware piece names, net movements, and
  one last value per player and line for changes and transfers.
- `src/design`: other-player places, equal piles, state looks, clause text,
  filled regions, and the inspectors and gestures for them.
- `src/samples`: the town rules, the exported table, and the sample registry.
- `scripts/shots.mjs`: Dice town start, middle, prompt and end captures at both
  sizes and in both themes, for two, three and four players. `SHOT_SAMPLES` can
  limit a screenshot run to this sample.

The complete editor-source set changed for T2 to T5 is:

```text
apps/editor/src/design/edits/index.ts
apps/editor/src/design/edits/otherPlaces.ts
apps/editor/src/design/edits/pieces.ts
apps/editor/src/design/edits/project.ts
apps/editor/src/design/inspectors/PieceInspector.tsx
apps/editor/src/design/inspectors/RegionInspector.tsx
apps/editor/src/design/inspectors/ZoneInspector.tsx
apps/editor/src/design/PiecePicture.tsx
apps/editor/src/design/table/DesignStage.tsx
apps/editor/src/design/table/draft.ts
apps/editor/src/design/table/useZoneGestures.ts
apps/editor/src/play/PlayScreen.tsx
apps/editor/src/play/resolve.ts
apps/editor/src/play/story.ts
apps/editor/src/play/usePlay.ts
apps/editor/src/play/useSelections.ts
apps/editor/src/samples/index.ts
apps/editor/src/samples/town.json
apps/editor/src/samples/town-rules.json
apps/editor/src/table/arrange.ts
apps/editor/src/table/draw/card.ts
apps/editor/src/table/draw/index.ts
apps/editor/src/table/draw/label.ts
apps/editor/src/table/draw/primitives.ts
apps/editor/src/table/draw/symbols.ts
apps/editor/src/table/draw/zone.ts
apps/editor/src/table/labels.ts
apps/editor/src/table/layout.ts
apps/editor/src/table/motion.ts
apps/editor/src/table/pieceKeys.ts
apps/editor/src/table/pins.ts
apps/editor/src/table/scene.ts
apps/editor/src/table/stage/StageProxies.tsx
apps/editor/src/table/stage/StageTooltip.tsx
apps/editor/src/table/stage/TableStage.module.css
apps/editor/src/table/stage/TableStage.tsx
apps/editor/src/table/stage/tooltipText.ts
apps/editor/src/table/stage/useStagePointer.ts
apps/editor/src/table/stage/useStageTooltip.ts
apps/editor/src/table/stage/useTableMotion.ts
apps/editor/src/table/stage/useTableScene.ts
apps/editor/src/table/stage/utils.ts
apps/editor/src/table/tray.ts
apps/editor/src/table/types.ts
```

## Verification

- `packages/engine/test/fixtures/town-games.json` pins complete two-, three- and
  four-player games with their moves, results and SHA-256 event-stream checksums.
  `town-games.test.ts` replays them in both `all` and `rules` modes and checks
  card and coin conservation, including bank transfers and one copy of each
  purple kind per player.
- `town-real.test.ts` initializes the real `samples/town.json` for two, three and
  four players. Every player's four landmarks start as `building`, and every
  player can finish every landmark in the build step with enough coins. Sixty
  random games per player count produced at least one win for every player.
  The older synthetic `town-table.mjs` fixture and the manual `building` state in
  `finishLandmark` hid the setup error; the new tests use the exported sample as
  the Hex tests do.
- `town-playouts.test.ts` runs 100 random playouts per player count, with a
  2,000-move cap. All 300 ended:

| Players | Playouts | Ended | Steps | Elapsed | Steps/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 | 100 | 100 | 19,256 | 6,319.6 ms | 3,047 |
| 3 | 100 | 100 | 21,472 | 6,867.5 ms | 3,127 |
| 4 | 100 | 100 | 23,770 | 8,102.4 ms | 2,934 |

- `test-browser/town-game.spec.ts` plays by clicking through an exchange, a
  payment question and a finished landmark, then undoes and reloads before
  finishing the game. `design-acceptance-town.spec.ts` also rebuilds and exports
  the sample exactly.
- `docs/ui/after/` contains Dice town Design, start and middle screenshots for
  two, three and four players, prompt screenshots for all three counts, and end
  screenshots for two players, at 1440×900 and 1024×768 in light and dark
  themes. The shots script also refreshes the existing dialog and template
  images and the new card symbols.
- `packages/engine/bench/bench.mjs` includes Dice town for two, three and four
  players. The figures are in `benchmarks.md`.

## Presentation needs

All are expressed by presentation data: other-player places, equal piles, state
looks, clause text, cell counts, pins in label strips, filled regions, compact
bands, readable faded colours and badge placement. No presentation requirement
remains open for Dice town.

## Speed

| | 2 players | 3 players | 4 players |
| --- | ---: | ---: | ---: |
| Steps/s, first | 1,770 | – | – |
| Steps/s now | 4,230 | 3,820 | 3,370 |
| 1,000 bot iterations (30 moves) | 6.4 s | 6.6 s | 7.6 s |
| 1,000 full games | 44.7 s | 56.2 s | 71.3 s |

Collecting the cards that react took over half of every step; three general changes brought it down: an index of the kinds of pieces that use a template, named values calculated once for a whole collection, and asking the part of a condition that is the same for all cards only once. The goal of 3 s is still missed; reasons in `benchmarks.md`.

## Found on the way

- Setup initially marked only the first player's landmarks. Dealing and marking
  now happen per player, in that order, against that player's landmark zone.
- A hidden, unchoosable piece no longer counts as a table choice; its question
  remains an off-table action. Story text no longer infers a kind from hidden
  project definitions, and transfers report both players' final values once.
- The window shortcut tests cover a false leading condition, piece-only errors,
  reordered conditions, clause/icon/keyword references and a changed project in
  a new game. Browser effect prompts use the same focus-and-Enter path as other
  table proxies.
