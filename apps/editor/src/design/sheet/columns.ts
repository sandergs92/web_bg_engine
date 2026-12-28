import { assertValidAttributeValue } from "@web-bg/engine";
import type {
  AttributeDefinition,
  ComponentDefinition,
  ComponentType,
  EntityId,
  JsonValue,
  Project,
  Seat,
} from "@web-bg/engine";

import { cardDrawing } from "../../table/draw/defaults.js";
import { EditError } from "../edit.js";
import { setCardFace, updateCardAppearance } from "../edits/cardFaces.js";
import { setAttributeValue, updatePiece } from "../edits/pieces.js";
import { setCopiesOnTable, setStartZone } from "../edits/table.js";
import { pieceDisplayName, zoneDisplayName } from "../tree/actions.js";

export type SheetColumnKind = "name" | "copies" | "starts" | "face" | "text" | "attribute";

export interface SheetColumn {
  id: string;
  name: string;
  kind: SheetColumnKind;
  attributeId?: EntityId;
  attributeType?: "string" | "number" | "boolean";
  read: (project: Project, layoutId: EntityId, piece: ComponentDefinition) => string;
  write: (project: Project, layoutId: EntityId, pieceId: EntityId, text: string) => Project;
}

interface ZoneChoice {
  instanceId: EntityId;
  definitionId: EntityId;
  seatId: EntityId | null;
  name: string;
  perSeat: boolean;
}

function normalized(text: string): string {
  return text.trim().toLocaleLowerCase().replace(/\s+/gu, " ");
}

function pieceById(project: Project, pieceId: EntityId): ComponentDefinition {
  const piece = project.componentDefinitions.find((candidate) => candidate.id === pieceId);
  if (piece === undefined) throw new EditError("Choose one piece to edit.");
  return piece;
}

function parseNumber(text: string, message: string): number {
  const value = text.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) {
    throw new EditError(message);
  }
  const parsed = Number(value.replace(",", "."));
  if (!Number.isFinite(parsed) || !Number.isSafeInteger(parsed)) {
    throw new EditError(message);
  }
  return parsed;
}

function parseBoolean(text: string): boolean {
  const value = normalized(text);
  if (value === "" || value === "no" || value === "false" || value === "0") return false;
  if (value === "yes" || value === "true" || value === "1") return true;
  throw new EditError("Use yes or no.");
}

function playerLabel(playerId: EntityId | null | undefined, seats: readonly Seat[]): string {
  const seat = seats.find((candidate) => candidate.id === playerId);
  if (seat !== undefined) return seat.displayName;
  const match = /^s(\d+)$/.exec(playerId ?? "");
  return match === null ? "Player" : `Player ${match[1]}`;
}

function playerId(label: string, seats: readonly Seat[]): EntityId {
  const wanted = normalized(label);
  const seat = seats.find(
    (candidate, index) =>
      normalized(candidate.displayName) === wanted || normalized(`Player ${index + 1}`) === wanted,
  );
  if (seat !== undefined) return seat.id;
  const match = /^player\s+(\d+)$/i.exec(label.trim());
  if (match !== null) {
    const id = `s${match[1]}`;
    if (seats.length === 0 || seats.some((candidate) => candidate.id === id)) return id;
  }
  throw new EditError("Choose a player by name.");
}

function zoneChoices(project: Project, layoutId: EntityId): ZoneChoice[] {
  const layout = project.layouts.find((candidate) => candidate.id === layoutId);
  if (layout === undefined) throw new EditError("Choose one table layout to edit.");
  return layout.zones.flatMap((instance) => {
    const definition = project.zoneDefinitions.find(
      (candidate) => candidate.id === instance.definitionId,
    );
    if (definition === undefined) return [];
    return [
      {
        instanceId: instance.id,
        definitionId: definition.id,
        seatId: instance.seatId,
        name: zoneDisplayName(project, definition.id),
        perSeat: definition.perSeat,
      },
    ];
  });
}

function startingLabel(
  project: Project,
  layoutId: EntityId,
  piece: ComponentDefinition,
  seats: readonly Seat[],
): string {
  const layout = project.layouts.find((candidate) => candidate.id === layoutId);
  if (layout === undefined) return "";
  const copies = layout.components.filter((copy) => copy.definitionId === piece.id);
  const choices = zoneChoices(project, layoutId);
  const labels = copies.map((copy) => {
    const choice = choices.find((candidate) => candidate.instanceId === copy.zoneId);
    if (choice === undefined) return "Mixed";
    if (!choice.perSeat) return choice.name;
    const firstPlayer = seats[0]?.id ?? "s1";
    const player = copy.owner ?? choice.seatId ?? firstPlayer;
    return `${choice.name}, ${playerLabel(player, seats)}`;
  });
  const unique = [...new Set(labels)];
  if (unique.length === 0) return "";
  return unique.length === 1 ? unique[0]! : "Mixed";
}

function writeStartingPlace(
  project: Project,
  layoutId: EntityId,
  pieceId: EntityId,
  text: string,
  seats: readonly Seat[],
): Project {
  if (text.trim() === "") return setCopiesOnTable(project, layoutId, pieceId, 0);
  const choices = zoneChoices(project, layoutId);
  const whole = choices.find((choice) => normalized(choice.name) === normalized(text));
  let choice = whole;
  let playerText: string | undefined;
  if (choice === undefined) {
    const comma = text.lastIndexOf(",");
    if (comma >= 0) {
      const zoneName = text.slice(0, comma);
      playerText = text.slice(comma + 1);
      choice = choices.find((candidate) => normalized(candidate.name) === normalized(zoneName));
    }
  }
  if (choice === undefined) {
    const match = /^(.*?)\s+(Player\s+\d+)$/i.exec(text.trim());
    if (match !== null) {
      playerText = match[2];
      choice = choices.find((candidate) => normalized(candidate.name) === normalized(match[1]!));
    }
  }
  if (choice === undefined) throw new EditError("Choose a starting zone by name.");
  let player: EntityId | null = null;
  if (choice.perSeat) {
    player = playerText === undefined ? (seats[0]?.id ?? "s1") : playerId(playerText, seats);
  } else if (playerText !== undefined) {
    throw new EditError("That zone is not for one player.");
  }
  const target =
    choice.perSeat && player !== null
      ? (choices.find(
          (candidate) =>
            candidate.definitionId === choice!.definitionId && candidate.seatId === player,
        ) ?? choice)
      : choice;
  return setStartZone(project, layoutId, pieceId, {
    zoneId: target.instanceId,
    player,
  });
}

function faceName(project: Project, piece: ComponentDefinition): string {
  const appearance = piece.appearance;
  if (piece.type !== "card" || appearance?.kind !== "card") return "Automatic";
  const layout = (project.cardLayouts ?? []).find(
    (candidate) => candidate.id === appearance.front.layoutId,
  );
  if (layout === undefined || (layout as { automatic?: boolean }).automatic === true) {
    return "Automatic";
  }
  return layout.name;
}

function writeFace(project: Project, pieceId: EntityId, text: string): Project {
  const wanted = normalized(text);
  if (wanted === "" || wanted === "automatic" || wanted === "automatic card face") {
    return setCardFace(project, pieceId, "front", "automatic");
  }
  const face = (project.cardLayouts ?? []).find(
    (candidate) => normalized(candidate.name) === wanted,
  );
  if (face === undefined) throw new EditError("Choose a card face by name.");
  return setCardFace(project, pieceId, "front", face.id);
}

function attributeDefinitions(project: Project, kind: ComponentType): AttributeDefinition[] {
  const definitions = new Map<EntityId, AttributeDefinition>();
  for (const piece of project.componentDefinitions) {
    if (piece.type !== kind) continue;
    for (const attribute of piece.attributes) {
      if (attribute.type === "json" || definitions.has(attribute.id)) continue;
      definitions.set(attribute.id, attribute);
    }
  }
  return [...definitions.values()];
}

function writeAttribute(
  project: Project,
  pieceId: EntityId,
  definition: AttributeDefinition,
  value: JsonValue,
): Project {
  const piece = pieceById(project, pieceId);
  if (!piece.attributes.some((attribute) => attribute.id === definition.id)) {
    try {
      assertValidAttributeValue(value, definition.type, "Attribute value");
    } catch {
      throw new EditError("That value is not valid for this attribute.");
    }
    return updatePiece(project, pieceId, {
      attributes: [...piece.attributes, { ...definition, defaultValue: value }],
    });
  }
  return setAttributeValue(project, pieceId, definition.id, value);
}

/** The editable columns for one kind, in sheet order. JSON stays in Advanced. */
export function sheetColumns(
  project: Project,
  kind: ComponentType,
  seats: readonly Seat[] = [],
): SheetColumn[] {
  const columns: SheetColumn[] = [
    {
      id: "name",
      name: "Name",
      kind: "name",
      read: (_project, _layoutId, piece) => pieceDisplayName(_project, piece.id),
      write: (current, _layoutId, pieceId, text) => updatePiece(current, pieceId, { name: text }),
    },
    {
      id: "copies",
      name: "Copies",
      kind: "copies",
      read: (current, layoutId, piece) =>
        String(
          current.layouts
            .find((layout) => layout.id === layoutId)
            ?.components.filter((copy) => copy.definitionId === piece.id).length ?? 0,
        ),
      write: (current, layoutId, pieceId, text) =>
        setCopiesOnTable(
          current,
          layoutId,
          pieceId,
          parseNumber(text.trim() === "" ? "0" : text, "Enter a whole number of copies."),
        ),
    },
    {
      id: "starts",
      name: "Starts in",
      kind: "starts",
      read: (current, layoutId, piece) => startingLabel(current, layoutId, piece, seats),
      write: (current, layoutId, pieceId, text) =>
        writeStartingPlace(current, layoutId, pieceId, text, seats),
    },
  ];
  if (kind === "card") {
    columns.push(
      {
        id: "face",
        name: "Face",
        kind: "face",
        read: (current, _layoutId, piece) => faceName(current, piece),
        write: (current, _layoutId, pieceId, text) => writeFace(current, pieceId, text),
      },
      {
        id: "text",
        name: "Text",
        kind: "text",
        read: (current, _layoutId, piece) =>
          cardDrawing(piece, current, {}, "front")?.face.text ?? "",
        write: (current, _layoutId, pieceId, text) =>
          updateCardAppearance(current, pieceId, (appearance) => ({
            ...appearance,
            front: { ...appearance.front, text },
          })),
      },
    );
  }
  for (const definition of attributeDefinitions(project, kind)) {
    columns.push({
      id: `attribute:${definition.id}`,
      name: definition.name,
      kind: "attribute",
      attributeId: definition.id,
      attributeType: definition.type as "string" | "number" | "boolean",
      read: (_current, _layoutId, piece) => {
        const attribute = piece.attributes.find((candidate) => candidate.id === definition.id);
        if (attribute === undefined) return "";
        if (attribute.type === "boolean") return attribute.defaultValue ? "yes" : "no";
        return String(attribute.defaultValue ?? "");
      },
      write: (current, _layoutId, pieceId, text) => {
        let value: JsonValue = text;
        if (definition.type === "number") {
          value = parseNumber(text.trim() === "" ? "0" : text, "Enter a whole number.");
        } else if (definition.type === "boolean") {
          value = parseBoolean(text);
        }
        return writeAttribute(current, pieceId, definition, value);
      },
    });
  }
  return columns;
}
