import { SYMBOL_NAMES } from "@web-bg/engine";
import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  CardRegionStyle,
  ComponentAppearance,
  ComponentDefinition,
  JsonValue,
  Project,
  SymbolName,
} from "@web-bg/engine";
import { cardColors } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";

export interface AutomaticCardRegion extends CardRegionDefinition {
  /** The attribute name printed beside an automatic value. */
  label?: string;
}

export interface AutomaticCardLayout extends CardFaceLayoutDefinition {
  automatic?: true;
  regions: AutomaticCardRegion[];
}

export interface CardDrawing {
  face: CardFace;
  layout: CardFaceLayoutDefinition;
}

export type TokenAppearance = Extract<ComponentAppearance, { kind: "token" }>;

function effectiveValue(
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
  attributeId: string,
): JsonValue | undefined {
  if (Object.prototype.hasOwnProperty.call(face.fields, attributeId)) {
    return face.fields[attributeId];
  }
  return attributes[attributeId];
}

export function drawingAttributes(
  definition: ComponentDefinition,
  attributes: Readonly<Record<string, JsonValue>>,
): Record<string, JsonValue> {
  const result: Record<string, JsonValue> = Object.fromEntries(
    definition.attributes.map((attribute) => [attribute.id, attribute.defaultValue]),
  );
  for (const [id, value] of Object.entries(attributes)) result[id] = value;
  return result;
}

function definitionValue(
  definition: ComponentDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
  attributeId: string,
): JsonValue | undefined {
  const attribute = definition.attributes.find((candidate) => candidate.id === attributeId);
  const value = effectiveValue(face, attributes, attributeId);
  return value === undefined ? attribute?.defaultValue : value;
}

/** Return a shared vector symbol for a value such as "heart" or "hearts". */
export function symbolForValue(value: JsonValue | undefined): SymbolName | null {
  if (typeof value !== "string") return null;
  const word = value.trim().toLowerCase();
  const singular = word.endsWith("s") ? word.slice(0, -1) : word;
  return SYMBOL_NAMES.find((name) => name === word || name === singular) ?? null;
}

export function symbolColour(name: SymbolName): string {
  return name === "heart" || name === "diamond" ? tokens.card.symbolRed : cardColors.text;
}

export function automaticRegionLabel(
  layout: CardFaceLayoutDefinition,
  region: CardRegionDefinition,
): string | null {
  if ((layout as AutomaticCardLayout).automatic !== true) return null;
  return (region as AutomaticCardRegion).label ?? null;
}

const MAX_REGION_SIZE: Record<CardRegionDefinition["kind"], number> = {
  title: 6,
  text: 3.6,
  icon: 6,
  image: 6,
  field: 6,
};

/** Default region typography is derived from the authored rectangle, never from a game. */
export function regionStyle(
  region: CardRegionDefinition,
): Required<Pick<CardRegionStyle, "size" | "weight" | "align" | "valign">> {
  const field = region.kind === "field";
  return {
    size: region.style?.size ?? Math.min(region.height, MAX_REGION_SIZE[region.kind]),
    weight: region.style?.weight ?? (region.kind === "title" ? "bold" : "regular"),
    align: region.style?.align ?? (field ? "center" : "left"),
    valign: region.style?.valign ?? (field ? "middle" : "top"),
  };
}

function emptyFace(layoutId: string, title: string): CardFace {
  return { layoutId, title, text: "", image: null, icons: [], fields: {} };
}

/** Give an unstyled back its lattice and select a deck colour by layout position. */
export function defaultBackFace(face: CardFace, project: Project): CardFace {
  if (face.style !== undefined) return face;
  const layouts = project.cardLayouts ?? [];
  const index = Math.max(
    0,
    layouts.findIndex((layout) => layout.id === face.layoutId),
  );
  const colours = tokens.card.backs[index % tokens.card.backs.length]!;
  return {
    ...face,
    style: { background: colours.background, accent: colours.accent, pattern: "lattice" },
  };
}

function automaticLayout(
  definition: ComponentDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
): AutomaticCardLayout {
  const width = definition.size.width;
  const height = definition.size.height;
  const padding = Math.min(4, width / 8, height / 8);
  const titleHeight = Math.min(
    Math.max(6, height * 0.12),
    Math.max(1, height * 0.25),
  );
  const title: AutomaticCardRegion = {
    id: "automatic-title",
    kind: "title",
    x: padding,
    y: padding,
    width: Math.max(0, width - padding * 2),
    height: titleHeight,
    fieldAttributeId: null,
    style: { size: Math.min(titleHeight, 6), weight: "bold", align: "left", valign: "top" },
  };
  const regions: AutomaticCardRegion[] = [title];
  const candidates = definition.attributes.filter((attribute) => {
    const value = definitionValue(definition, face, attributes, attribute.id);
    if (typeof value === "number") return true;
    if (typeof value !== "string") return false;
    const text = value.trim();
    return text.length > 0 && text.length <= 12;
  });
  const primary = candidates[0];
  const others = definition.attributes.filter(
    (attribute) =>
      attribute.id !== primary?.id &&
      definitionValue(definition, face, attributes, attribute.id) !== undefined &&
      definitionValue(definition, face, attributes, attribute.id) !== null,
  );
  const bottomHeight = others.length === 0 ? 0 : Math.min(height * 0.28, others.length * 8);
  const middleY = padding + titleHeight + padding;
  const bottomY = height - padding - bottomHeight;
  const middleHeight = Math.min(
    Math.max(0, height * 0.34),
    Math.max(0, bottomY - middleY - (others.length > 0 ? padding : 0)),
  );
  if (middleHeight > 0 && primary !== undefined) {
    regions.push({
      id: "automatic-value",
      kind: "field",
      x: padding,
      y: middleY,
      width: Math.max(0, width - padding * 2),
      height: middleHeight,
      fieldAttributeId: primary.id,
      style: { size: middleHeight, align: "center", valign: "middle" },
    });
  } else if (middleHeight > 0 && face.text.length > 0) {
    regions.push({
      id: "automatic-text",
      kind: "text",
      x: padding,
      y: middleY,
      width: Math.max(0, width - padding * 2),
      height: middleHeight,
      fieldAttributeId: null,
      style: { size: Math.min(6, middleHeight), align: "center", valign: "middle" },
    });
  }
  if (others.length > 0) {
    const lineHeight = bottomHeight / others.length;
    others.forEach((attribute, index) => {
      regions.push({
        id: `automatic-attribute-${index}`,
        kind: "field",
        x: padding,
        y: bottomY + index * lineHeight,
        width: Math.max(0, width - padding * 2),
        height: lineHeight,
        fieldAttributeId: attribute.id,
        label: attribute.name,
        style: { size: lineHeight, align: "left", valign: "middle" },
      });
    });
  }
  return {
    id: `automatic-${definition.id}`,
    name: "Automatic card face",
    automatic: true,
    regions,
  };
}

export function automaticBackFace(project: Project): CardFace {
  return defaultBackFace(emptyFace("automatic-back", ""), project);
}

/** Resolve authored appearance first, then the general automatic face. */
export function cardDrawing(
  definition: ComponentDefinition,
  project: Project,
  attributes: Readonly<Record<string, JsonValue>>,
  side: "front" | "back",
): CardDrawing | null {
  if (definition.type !== "card") return null;
  const appearance = definition.appearance;
  if (appearance?.kind !== "card") {
    const name = definition.name || "Card";
    const front = emptyFace("automatic-front", name);
    const back = defaultBackFace(emptyFace("automatic-back", ""), project);
    return side === "back"
      ? { face: back, layout: { id: back.layoutId, name: "Back", regions: [] } }
      : { face: front, layout: automaticLayout(definition, front, attributes) };
  }
  const authored = side === "back" ? appearance.back : appearance.front;
  const layout = project.cardLayouts?.find((candidate) => candidate.id === authored.layoutId);
  if (side === "back") {
    return {
      face: defaultBackFace(authored, project),
      layout: layout ?? { id: authored.layoutId, name: "Back", regions: [] },
    };
  }
  if (layout === undefined || layout.regions.length === 0) {
    const automatic = automaticLayout(definition, authored, attributes);
    return {
      face: authored,
      layout:
        layout?.valueStyles === undefined
          ? automatic
          : { ...automatic, valueStyles: layout.valueStyles },
    };
  }
  return { face: authored, layout };
}

/** A missing token appearance becomes a disc coloured by its project position. */
export function defaultTokenAppearance(
  definition: ComponentDefinition,
  project: Project,
  seatColours: readonly string[] = tokens.seats.light.map((seat) => seat.fill),
): TokenAppearance | null {
  if (definition.appearance?.kind === "token") return definition.appearance;
  if (definition.type !== "token") return null;
  const index = Math.max(
    0,
    project.componentDefinitions.findIndex((candidate) => candidate.id === definition.id),
  );
  const color = seatColours[index % seatColours.length] ?? tokens.seats.light[0]!.fill;
  return { kind: "token", shape: "disc", color, customShape: null };
}
