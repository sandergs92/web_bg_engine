import type { Project } from "@web-bg/engine";

import {
  addAttribute,
  addPiece,
  addZone,
  placeOnTable,
  setAttributeValue,
  setProjectField,
  updateZone,
} from "../design/edits/index.js";
import { emptyTable } from "./emptyTable.js";
import { rectangle } from "./blank.js";

const suits = [
  { name: "Clubs", value: "clubs" },
  { name: "Diamonds", value: "diamonds" },
  { name: "Hearts", value: "hearts" },
  { name: "Spades", value: "spades" },
] as const;

const ranks = [
  { name: "Ace", value: "A" },
  { name: "Two", value: "2" },
  { name: "Three", value: "3" },
  { name: "Four", value: "4" },
  { name: "Five", value: "5" },
  { name: "Six", value: "6" },
  { name: "Seven", value: "7" },
  { name: "Eight", value: "8" },
  { name: "Nine", value: "9" },
  { name: "Ten", value: "10" },
  { name: "Jack", value: "J" },
  { name: "Queen", value: "Q" },
  { name: "King", value: "K" },
] as const;

/** A complete deck and the usual piles, built only with designer edits. */
export function cardGame(): Project {
  let project = setProjectField(emptyTable(), {
    name: "Card game",
    description: "A deck of fifty-two cards with draw, discard and hand piles.",
    tableSize: { width: 900, height: 600 },
    playersMinimum: 2,
    playersMaximum: 4,
  });
  project = addZone(project, "stack", "Draw pile", rectangle(40, 40, 80, 104));
  project = updateZone(project, "draw-pile", { visibility: "hidden-from-all" });
  project = addZone(project, "stack", "Discard pile", rectangle(140, 40, 80, 104));
  project = addZone(project, "hand", "Hand", rectangle(40, 480, 820, 100));

  let columns = false;
  let rankAttributeId: string | undefined;
  let suitAttributeId: string | undefined;
  for (const suit of suits) {
    for (const rank of ranks) {
      const name = `${rank.name} of ${suit.name}`;
      project = addPiece(project, "card", name);
      if (!columns) {
        project = addAttribute(project, "card", "Rank", "string");
        project = addAttribute(project, "card", "Suit", "string");
        const first = project.componentDefinitions.at(-1)!;
        rankAttributeId = first.attributes.find((attribute) => attribute.name === "Rank")?.id;
        suitAttributeId = first.attributes.find((attribute) => attribute.name === "Suit")?.id;
        columns = true;
      }
      const piece = project.componentDefinitions.at(-1)!;
      if (rankAttributeId === undefined || suitAttributeId === undefined) {
        throw new Error("The card attributes were not created.");
      }
      project = setAttributeValue(project, piece.id, rankAttributeId, rank.value);
      project = setAttributeValue(project, piece.id, suitAttributeId, suit.value);
      project = placeOnTable(project, project.layouts[0]!.id, piece.id, {
        zoneId: "draw-pile",
      });
    }
  }
  return project;
}
