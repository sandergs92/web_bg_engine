import type { Project } from "@web-bg/engine";

import {
  addPiece,
  addZone,
  placeOnTable,
  setCopiesOnTable,
  setPerPlayer,
  setProjectField,
  setZoneShape,
  setZoneGrid,
  setZoneHost,
  updatePiece,
} from "../design/edits/index.js";
import { createDefaultSeats } from "../project.js";
import { emptyTable } from "./emptyTable.js";
import { rectangle } from "./blank.js";

/** A two-player board with an eight-by-eight playing surface and supplies. */
export function boardGame(): Project {
  let project = setProjectField(emptyTable(), {
    name: "Board game",
    description: "A board with an eight-by-eight grid and a supply for each player.",
    tableSize: { width: 700, height: 450 },
    playersMinimum: 2,
    playersMaximum: 2,
  });
  project = addZone(project, "pool", "Supply", rectangle(360, 30, 280, 300));
  project = setPerPlayer(project, "supply", true);

  for (const [name, player] of [
    ["Blue piece", "s1"],
    ["Orange piece", "s2"],
  ] as const) {
    project = addPiece(project, "token", name);
    const piece = project.componentDefinitions.at(-1)!;
    project = updatePiece(project, piece.id, { quantity: 12 });
    project = setCopiesOnTable(project, project.layouts[0]!.id, piece.id, 12, {
      zoneId: "supply",
      player,
    });
  }

  project = addZone(project, "pool", "Board", rectangle(30, 30, 300, 300));
  project = addPiece(project, "board", "Game board");
  const board = project.componentDefinitions.at(-1)!;
  project = updatePiece(project, board.id, { size: { width: 300, height: 300 } });
  project = placeOnTable(project, project.layouts[0]!.id, board.id, {
    zoneId: "board",
  });
  const boardInstance = project.layouts[0]!.components.find(
    (component) => component.definitionId === board.id,
  )!;

  project = addZone(project, "grid", "Squares", rectangle(40, 40, 280, 280));
  project = setZoneGrid(project, "squares", { rows: 8, columns: 8 });
  project = setZoneHost(
    project,
    project.layouts[0]!.id,
    createDefaultSeats(2),
    "squares",
    boardInstance.id,
  );
  project = setZoneShape(project, "squares", rectangle(10, 10, 280, 280));
  return project;
}
