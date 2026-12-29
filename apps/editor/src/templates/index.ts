import type { Project } from "@web-bg/engine";

import { boardGame } from "./boardGame.js";
import { cardGame } from "./cardGame.js";
import { emptyTable } from "./emptyTable.js";

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  load(): Project;
}

export const templates: ProjectTemplate[] = [
  {
    id: "empty-table",
    name: "Empty table",
    description: "A blank table for anything you want to build.",
    load: emptyTable,
  },
  {
    id: "card-game",
    name: "Card game",
    description: "52 cards, a draw pile, a discard pile and a hand per player.",
    load: cardGame,
  },
  {
    id: "board-game",
    name: "Board game",
    description: "An 8 by 8 board, two colours of pieces and a supply per player.",
    load: boardGame,
  },
];

export { boardGame, cardGame, emptyTable };
