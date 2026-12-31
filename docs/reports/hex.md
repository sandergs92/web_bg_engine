# Hex: what it took

The two boards are project data, not game-specific engine or editor code. The
rules are in `apps/editor/src/samples/hex-rules.json`; the tables are built in
Design by `test-browser/design-acceptance-hex.ts` and merged into
`samples/hex.json` by `npm run sample:hex`. The browser equality test rebuilds
both layouts and compares the complete export.

## Contract additions

Each also serves another game, named in `example_rulebooks/hex_mapping.md`; tests express the winning conditions of Y and Pentalath with them.

| Addition | What for |
| --- | --- |
| `grid.cells: "hex"`, `grid.missing` | Boards of six-sided cells; boards of any outline, also square ones |
| `cells`, `adjacentCells {axis?}` | All cells of a board; neighbours, or only those along one line |
| `cellAt`, `cellRow`, `cellColumn` | Make and read the address of a cell, for mirrored places and moves by a distance |
| `groups` | Values that hang together: chains, connected areas, rows of five |
| `ZoneDefinition.sides`, `cellNames` | Colours of a board's sides; names such as D4 at the edge, in the log and in tooltips |
| A zone that a table layout leaves out is nobody's neighbour | Tables that differ with the number of players |

## Changes to the interface

- `src/table`: `hex.ts` and `square.ts` (cells, sides, names), exact hit areas, arrow keys between six-sided cells, round outlines for round pieces.
- `src/play/Summary.tsx`: the end of a game is a list by place.
- `src/design`: cells of a board (shape, outline, leave out cells, sides, names), zones that a table layout leaves out, the setup of every layout checked with each edit, plain errors when importing.

- `src/play/story.ts` now includes a named cell at either end of a movement in
  consequence lines when the zone has `cellNames`. Thus a swap can read
  `Blue counter: Player 2's supply → B4` and
  `Red counter: D2 → Player 1's supply`. Zones without cell names retain their
  previous wording.
- `samples/hex-rules.json` adds the per-seat helper `winningChainPieces`. It is
  empty until somebody has won, then contains the component IDs of the winning
  chain. `highlight: true` makes the interface outline those pieces. The value
  is not read by any rule, so `valuesRulesNotice` excludes it from playout
  change reporting; it is evaluated only for the interface.
- The board zone names are `Board 7 by 7` and `Board 11 by 11`. The supply is a
  compact pile with its count and a `Counter Red` / `Counter Blue` pin, rather
  than a heap of counters.
- `scripts/shots.mjs` replays the pinned Hex games for the screenshot set. The
  end pictures show a bent winning chain before the board is full.

## Verification

- `packages/engine/test/fixtures/hex-games.json` pins both complete games with
  their moves, results and SHA-256 event-stream checksums. The suite replays
  them exactly in both `all` and `rules` modes.
- The suite runs 10 random playouts per board. Every playout ends with exactly
  one winner. A separate 200-per-board report run also ended with exactly one
  winner every time:

| Board | Playouts | Steps | Elapsed | Steps/s |
| --- | ---: | ---: | ---: | ---: |
| 7 by 7 | 200 | 8,443 | 1,393.4 ms | 6,059 |
| 11 by 11 | 200 | 21,394 | 8,854.7 ms | 2,416 |

- `test-browser/hex-game.spec.ts` plays by clicking, uses the opening swap,
  undoes a move, reloads in the middle and finishes the game.
- `docs/ui/after/` contains Design table, start, middle and end screenshots for
  both boards at 1440×900 and 1024×768 in both themes. The shots script also
  refreshes the existing non-Hex images in that directory.
- The benchmark rows for both layouts read `samples/hex.json` by layout name;
  the orchestrator measures them.

## Presentation needs

All are expressed by existing presentation data: grid side colours, cell names,
a helper value with `highlight`, and a per-seat value pinned to the supply. No
presentation requirement remains open for Hex.

## Speed

| | Steps/s, first | Now | 1,000 bot iterations, first | Now |
| --- | ---: | ---: | ---: | ---: |
| 7 by 7 | 1,520 | 6,070 | 14.3 s | 4.2 s |
| 11 by 11 | 173 | 2,760 | 53.7 s | 8.5 s |

Both miss the goal of 3 s; the reasons are in `benchmarks.md`. Every other game with many pieces or cells gains from the same work.

## Found on the way

- The browser tests hung now and then. Their development server stalled with 16 browsers. They now run against a finished build and gave the same result three times in a row.
- The look of the editor depends on the order in which its style sheets are bundled. Today development and build agree. Splitting the app into several bundles would change it (known issue in `progress.md`).
