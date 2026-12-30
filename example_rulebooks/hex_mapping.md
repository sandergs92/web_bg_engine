# How each rule of Hex is expressed: paper test

Checked against `rule_contract.md` before any engine work. **Missing** marks what the contract cannot say today.

## Project data

- **Pieces:** counters `red-counter` and `blue-counter`, discs.
- **Zones:** `board`, a grid of 11 by 11 or 7 by 7; `supply` per player, not shown in Play. A supply holds enough counters for half the board and one more: 25 and 61.
- **Two sizes:** two table layouts would share one zone definition, but the grid's size belongs to the zone. **Missing, small:** a layout cannot change a zone's grid. The two boards are therefore two zones, `board-7` and `board-11`, and each table layout holds one of them. **Missing:** today every layout holds every zone. See "What is missing", 5. The rules never name a board: the setup of each layout writes its board into the game attribute `board`, and the rules read that.
- **Game attributes:** `board` (set by the layout's setup), `currentSeat`, `swapAllowed` (setting, true), `placed` (counters placed so far).

## Rules

| Rule | Expressed as | Missing |
| --- | --- | --- |
| 1.1, 1.2 | A grid zone with six-sided cells, each lower row half a cell to the left | 1 |
| 1.3 | `adjacentCells {zoneId,cell}` | 2 |
| 1.4 | Row 0 is the top, the last row the bottom; column 0 left, the last right. Colours of the sides are presentation | 6 |
| 1.5 | Follows from rows and columns | |
| 2.1 | `seatRange` 2 to 2 | |
| 2.2 | Phases: a turn with active `currentSeat`, next itself | |
| 2.3 | Core action `place` with one generated move per empty cell: `component.move` of the top counter of the own supply to the cell. The cells come from `cells {zoneId}` instead of a list of 121 literals | 3 |
| 2.4 | No other action moves counters | |
| 3.1 to 3.4 | Core action `swap`, a custom move; condition: `swapAllowed`, `placed` = 1. Its effect keeps row and column of the first counter in two game attributes, moves that counter back to its owner's supply, and moves the top counter of the acting player to the mirrored cell with `cellAt`. The engine counts rows from the top and the printed board from the bottom, so "letter and number exchanged" is: new row = last index − old column, new column = last index − old row | 7 |
| 4.1 | Per-player value `chains`: `groups` of the player's cells through `adjacentCells`; the player wins when one group has a cell on each of their two sides | 4, 7 |
| 4.2 | End condition of the root phase: a player has a winning chain. `scoring.result` win or loss | |
| 4.3 | Nothing | |

## What is missing

Each addition names another game or mechanic it serves; "Are the additions wide enough?" checks the main ones.

1. **Grids of six-sided cells.** `grid.cells?`: `"square"` (default) or `"hex"`. Rows and columns stay the address of a cell. In a hex grid every lower row stands half a cell further to the left, so the whole grid is a parallelogram. `grid.missing?` is a list of cells that do not exist, for any grid. Design offers outlines that fill this list: parallelogram, triangle, hexagon, rectangle.
2. **Neighbours of a cell.** `adjacentCells {zoneId,cell,axis?}` gives the cells that exist and share an edge: up to six in a hex grid, four in a square one. With `axis` only the two along one line: 0 is the row, then turning on: 0 to 2 in a hex grid, 0 to 3 in a square one, where 1 and 3 are the diagonals.
3. **All cells of a grid.** `cells {zoneId}`, row by row, without the missing ones. Tic-tac-toe lists its nine cells by hand today; the market of Dice town is a grid as well.
4. **Connected groups.** `groups {of,neighbours}`: splits the values in `of` into groups that hang together. `neighbours` is evaluated for each value as item and gives its neighbours; those outside `of` do not count. It works for cells (`adjacentCells`) and for zones (`adjacentZones`), and gives the groups as lists, so that a rule can ask anything about them: which sides they touch, how many cells they have, who has the largest. A map game needs it for the largest connected area.
5. **A table layout without some zones.** Deleting a zone from one layout only. The engine already allows it: a layout lists its zones. Only Design adds and removes a zone in all layouts at once. Needed by every game whose table differs with the number of players.
6. **Presentation:** colours for the sides of a grid; letters and numbers as names of rows and columns, shown at the edge and used in the log ("placed a counter on D4"). Chess and most games on squares name their cells the same way.
7. **Making and reading a cell.** `cellAt {row,column}` makes an address from two whole numbers; `cellRow {cell}` and `cellColumn {cell}` read one, so that a rule can ask whether a cell of a group lies in the first row. Also needed by any game that moves pieces by a distance, such as chess or draughts.

## Are the additions wide enough?

- **Y (page 3): yes.** The board is a hex grid of 11 rows with row `r` holding `r + 1` cells: a parallelogram without the cells right of the diagonal (`missing`; outline "triangle"). The three sides are column 0, the last row, and the cells whose row equals their column. A player wins when one of their `groups` has a cell on each of the three. A test for exactly two sides would not have been enough; that is why the addition gives groups and not a path between two ends.
- **Pentalath (page 4): yes.** The board is a hex grid without two corners (outline "hexagon"). "A line of five or more" is a group of five or more along one `axis`: `groups` of the own cells with `adjacentCells {axis}` as neighbours, for the axes 0, 1 and 2. Without `axis` this would have failed, because a connected group need not be a straight line. The same expression covers three in a row on a square grid.
- **Also checked, not built:** Yavalath (four in a line without three before) works the same way. Cross needs "touches three sides that do not lie next to each other", which `groups` can answer. For Hex with three players a rule must know whether a player *can still* connect: `groups` over the own and the empty cells answers it.
- **Regions of a map** use `groups` with `adjacentZones`, for example "the largest connected area a player controls".
