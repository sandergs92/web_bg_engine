import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  CardSide,
  ComponentDefinition,
  JsonValue,
  SymbolName,
  ValueStyle,
} from "@web-bg/engine";
import { cardColors } from "../../theme/palette.js";
import type { TablePalette } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { Box } from "../layout.js";
import { drawSymbol, isSymbol } from "./symbols.js";

export interface DrawCardInput {
  definition: ComponentDefinition;
  attributes: Readonly<Record<string, JsonValue>>;
  cardLayouts: readonly CardFaceLayoutDefinition[] | undefined;
  side: CardSide;
  box: Box;
  palette: TablePalette;
  showIcons?: boolean;
}

interface TextOptions {
  size: number;
  minimumSize: number;
  weight: "regular" | "bold";
  align: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  color: string;
  allowTiny: boolean;
}

interface RegionValue {
  text: string | null;
  symbol: SymbolName | null;
  color: string;
}

interface ImageEntry {
  image: HTMLImageElement;
  loaded: boolean;
  callbacks: Set<() => void>;
}

const imageEntries = new Map<string, ImageEntry>();
const DEFAULT_SIZE: Record<CardRegionDefinition["kind"], number> = {
  title: 6,
  text: 3.6,
  icon: 6,
  image: 6,
  field: 6,
};

function millimetres(region: CardRegionDefinition): number {
  return region.style?.size ?? DEFAULT_SIZE[region.kind];
}

function regionBox(card: Box, region: CardRegionDefinition, scale: number): Box {
  return {
    x: card.x + region.x * scale,
    y: card.y + region.y * scale,
    width: region.width * scale,
    height: region.height * scale,
  };
}

function intersection(first: Box, second: Box): Box | null {
  const x = Math.max(first.x, second.x);
  const y = Math.max(first.y, second.y);
  const right = Math.min(first.x + first.width, second.x + second.width);
  const bottom = Math.min(first.y + first.height, second.y + second.height);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

function roundedRect(context: CanvasRenderingContext2D, box: Box, radius: number): void {
  const r = Math.max(0, Math.min(radius, box.width / 2, box.height / 2));
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  context.beginPath();
  context.moveTo(box.x + r, box.y);
  context.lineTo(right - r, box.y);
  context.quadraticCurveTo(right, box.y, right, box.y + r);
  context.lineTo(right, bottom - r);
  context.quadraticCurveTo(right, bottom, right - r, bottom);
  context.lineTo(box.x + r, bottom);
  context.quadraticCurveTo(box.x, bottom, box.x, bottom - r);
  context.lineTo(box.x, box.y + r);
  context.quadraticCurveTo(box.x, box.y, box.x + r, box.y);
  context.closePath();
}

function setFont(
  context: CanvasRenderingContext2D,
  size: number,
  weight: "regular" | "bold",
): void {
  context.font = `${weight === "bold" ? "700" : "400"} ${size}px ${tokens.type.fontFamily}`;
}

function valueKey(value: JsonValue): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? String(value);
}

function plainValue(value: JsonValue | undefined): string | null {
  if (value === undefined) return null;
  if (typeof value === "string") return value;
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? String(value);
}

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

function styleFor(
  layout: CardFaceLayoutDefinition,
  attributeId: string,
  value: JsonValue,
): ValueStyle | undefined {
  return layout.valueStyles?.[attributeId]?.[valueKey(value)];
}

function colourFor(
  layout: CardFaceLayoutDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
  region: CardRegionDefinition,
  ownStyle: ValueStyle | undefined,
): string {
  const colorBy = region.style?.colorBy;
  if (colorBy !== undefined) {
    const value = effectiveValue(face, attributes, colorBy);
    const style = value === undefined ? undefined : styleFor(layout, colorBy, value);
    if (style?.color !== undefined) return style.color;
  }
  return ownStyle?.color ?? cardColors.text;
}

function resolveFieldValue(
  layout: CardFaceLayoutDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
  region: CardRegionDefinition,
): RegionValue {
  const attributeId = region.fieldAttributeId;
  const value = attributeId === null ? undefined : effectiveValue(face, attributes, attributeId);
  const style =
    attributeId === null || value === undefined ? undefined : styleFor(layout, attributeId, value);
  const symbol = style?.symbol ?? null;
  const text = symbol === null ? (style?.text ?? plainValue(value)) : null;
  return { text, symbol, color: colourFor(layout, face, attributes, region, style) };
}

function ellipsize(context: CanvasRenderingContext2D, text: string, width: number): string {
  if (context.measureText(text).width <= width) return text;
  if (context.measureText("…").width > width) return "";
  const words = text.split(" ");
  for (let count = words.length - 1; count > 0; count -= 1) {
    const candidate = `${words.slice(0, count).join(" ")}…`;
    if (context.measureText(candidate).width <= width) return candidate;
  }
  const characters = Array.from(text);
  let low = 0;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const candidate = `${characters.slice(0, middle).join("")}…`;
    if (context.measureText(candidate).width <= width) low = middle;
    else high = middle - 1;
  }
  return `${characters.slice(0, low).join("")}…`;
}

function wrapText(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const result: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph
      .trim()
      .split(/\s+/)
      .filter((word) => word.length > 0);
    if (words.length === 0) {
      result.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line.length === 0 ? word : `${line} ${word}`;
      if (line.length > 0 && context.measureText(candidate).width > width) {
        result.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    result.push(line);
  }
  return result;
}

function layoutText(
  context: CanvasRenderingContext2D,
  text: string,
  box: Box,
  options: TextOptions,
): { lines: string[]; size: number } {
  if (text.length === 0 || box.width <= 0 || box.height <= 0)
    return { lines: [], size: options.size };
  let size = options.size;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    setFont(context, size, options.weight);
    const wrapped = wrapText(context, text, box.width);
    const tooWide = wrapped.some((line) => context.measureText(line).width > box.width);
    if (!tooWide || size <= options.minimumSize + 0.001) {
      const lineHeight = size * 1.2;
      const maximumLines = Math.max(1, Math.floor(box.height / lineHeight));
      const lines = wrapped
        .slice(0, maximumLines)
        .map((line) => ellipsize(context, line, box.width));
      if (wrapped.length > maximumLines && lines.length > 0) {
        const last = lines.length - 1;
        lines[last] = ellipsize(context, `${lines[last] ?? ""} …`, box.width);
      }
      return { lines, size };
    }
    size = Math.max(options.minimumSize, size * 0.9);
  }
  return { lines: [], size };
}

function drawText(
  context: CanvasRenderingContext2D,
  text: string,
  box: Box,
  options: TextOptions,
): void {
  const layout = layoutText(context, text, box, options);
  if (layout.lines.length === 0 || (layout.size < 7 && !options.allowTiny)) return;
  setFont(context, layout.size, options.weight);
  context.fillStyle = options.color;
  context.textAlign = options.align;
  context.textBaseline = "top";
  const lineHeight = layout.size * 1.2;
  const totalHeight = layout.lines.length * lineHeight;
  let y = box.y;
  if (options.valign === "middle") y += Math.max(0, (box.height - totalHeight) / 2);
  if (options.valign === "bottom") y += Math.max(0, box.height - totalHeight);
  const x =
    options.align === "center"
      ? box.x + box.width / 2
      : options.align === "right"
        ? box.x + box.width
        : box.x;
  for (const line of layout.lines) {
    if (line.length > 0) context.fillText(line, x, y);
    y += lineHeight;
  }
}

function textOptions(
  region: CardRegionDefinition,
  scale: number,
  color: string,
  allowTiny: boolean,
  size?: number,
): TextOptions {
  const actualSize = size ?? millimetres(region) * scale;
  return {
    size: actualSize,
    minimumSize: size === undefined ? actualSize * 0.6 : actualSize,
    weight: region.style?.weight ?? "regular",
    align: region.style?.align ?? "left",
    valign: region.style?.valign ?? "top",
    color,
    allowTiny,
  };
}

function symbolBox(
  box: Box,
  align: "left" | "center" | "right",
  valign: "top" | "middle" | "bottom",
): Box {
  const size = Math.min(box.width, box.height);
  const x =
    align === "center"
      ? box.x + (box.width - size) / 2
      : align === "right"
        ? box.x + box.width - size
        : box.x;
  const y =
    valign === "middle"
      ? box.y + (box.height - size) / 2
      : valign === "bottom"
        ? box.y + box.height - size
        : box.y;
  return { x, y, width: size, height: size };
}

function loadImage(url: string, onLoad: () => void): HTMLImageElement | null {
  if (typeof Image === "undefined" || url.length === 0) return null;
  const existing = imageEntries.get(url);
  if (existing !== undefined) {
    if (existing.loaded) return existing.image;
    existing.callbacks.add(onLoad);
    return null;
  }
  const image = new Image();
  const entry: ImageEntry = { image, loaded: false, callbacks: new Set([onLoad]) };
  imageEntries.set(url, entry);
  image.onload = () => {
    entry.loaded = image.naturalWidth > 0;
    const callbacks = [...entry.callbacks];
    entry.callbacks.clear();
    if (entry.loaded) for (const callback of callbacks) callback();
  };
  image.onerror = () => entry.callbacks.clear();
  image.src = url;
  if (image.complete && image.naturalWidth > 0) {
    entry.loaded = true;
    entry.callbacks.clear();
    return image;
  }
  return null;
}

function drawPattern(
  context: CanvasRenderingContext2D,
  face: CardFace,
  box: Box,
  scale: number,
  palette: TablePalette,
): void {
  const style = face.style;
  if (style === undefined || style.pattern === "plain") return;
  const inset = 3.5 * scale;
  const frame = {
    x: box.x + inset,
    y: box.y + inset,
    width: box.width - inset * 2,
    height: box.height - inset * 2,
  };
  if (frame.width <= 0 || frame.height <= 0) return;
  const accent = style.accent ?? palette.accent;
  const lineWidth = Math.max(0.5, scale * 0.25);
  context.save();
  context.beginPath();
  context.rect(frame.x, frame.y, frame.width, frame.height);
  context.clip();
  context.strokeStyle = accent;
  context.fillStyle = accent;
  context.lineWidth = 0.6 * scale;
  context.strokeRect(frame.x, frame.y, frame.width, frame.height);
  context.lineWidth = lineWidth;
  const spacing = Math.max(4, scale * 7);
  if (style.pattern === "lattice") {
    for (let x = frame.x - frame.height; x < frame.x + frame.width; x += spacing) {
      context.beginPath();
      context.moveTo(x, frame.y);
      context.lineTo(x + frame.height, frame.y + frame.height);
      context.stroke();
      context.beginPath();
      context.moveTo(x, frame.y + frame.height);
      context.lineTo(x + frame.height, frame.y);
      context.stroke();
    }
  } else if (style.pattern === "stripes") {
    for (let x = frame.x; x <= frame.x + frame.width; x += spacing) {
      context.beginPath();
      context.moveTo(x, frame.y);
      context.lineTo(x, frame.y + frame.height);
      context.stroke();
    }
  } else if (style.pattern === "dots") {
    const radius = Math.max(0.5, scale * 0.6);
    for (let y = frame.y; y <= frame.y + frame.height; y += spacing) {
      for (let x = frame.x; x <= frame.x + frame.width; x += spacing) {
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
      }
    }
  } else if (style.pattern === "rays") {
    const centerX = frame.x + frame.width / 2;
    const centerY = frame.y + frame.height / 2;
    const radius = Math.hypot(frame.width, frame.height);
    for (let index = 0; index < 12; index += 1) {
      const angle = (index * Math.PI) / 6;
      context.beginPath();
      context.moveTo(centerX, centerY);
      context.lineTo(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius);
      context.stroke();
    }
  }
  context.restore();
}

function drawBody(
  context: CanvasRenderingContext2D,
  face: CardFace,
  box: Box,
  scale: number,
): number {
  const radius = Math.max(3, 3 * scale);
  context.save();
  context.shadowColor = cardColors.shadow;
  context.shadowBlur = 4;
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 1;
  context.fillStyle = face.style?.background ?? cardColors.background;
  roundedRect(context, box, radius);
  context.fill();
  context.restore();
  return radius;
}

function drawEdge(context: CanvasRenderingContext2D, box: Box, radius: number): void {
  context.save();
  context.strokeStyle = cardColors.edge;
  context.lineWidth = 1;
  roundedRect(context, box, radius);
  context.stroke();
  context.restore();
}

function drawField(
  context: CanvasRenderingContext2D,
  layout: CardFaceLayoutDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
  region: CardRegionDefinition,
  box: Box,
  scale: number,
): void {
  const value = resolveFieldValue(layout, face, attributes, region);
  if (value.symbol !== null) {
    drawSymbol(
      context,
      value.symbol,
      symbolBox(box, region.style?.align ?? "left", region.style?.valign ?? "top"),
      value.color,
    );
  } else if (value.text !== null) {
    drawText(context, value.text, box, textOptions(region, scale, value.color, true));
  }
}

function drawIcon(
  context: CanvasRenderingContext2D,
  definition: ComponentDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
  layout: CardFaceLayoutDefinition,
  region: CardRegionDefinition,
  box: Box,
  scale: number,
  iconIndex: number,
): void {
  const slotted = face.icons[iconIndex];
  const referenced =
    region.fieldAttributeId === null
      ? undefined
      : definition.icons.find((icon) => icon.id === region.fieldAttributeId);
  const icon = definition.icons.find((candidate) => candidate.id === slotted) ?? referenced;
  const name = icon?.name ?? slotted;
  if (name === undefined) return;
  const color = colourFor(layout, face, attributes, region, undefined);
  if (isSymbol(name)) {
    drawSymbol(
      context,
      name,
      symbolBox(box, region.style?.align ?? "left", region.style?.valign ?? "top"),
      color,
    );
  } else {
    drawText(context, name, box, textOptions(region, scale, color, false));
  }
}

function drawRegion(
  context: CanvasRenderingContext2D,
  input: DrawCardInput,
  face: CardFace,
  layout: CardFaceLayoutDefinition,
  region: CardRegionDefinition,
  scale: number,
  image: HTMLImageElement | null,
  iconIndex: number,
): void {
  const original = regionBox(input.box, region, scale);
  const box = intersection(input.box, original);
  if (box === null) return;
  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
  if (region.style?.rotate === 180) {
    const centerX = original.x + original.width / 2;
    const centerY = original.y + original.height / 2;
    context.translate(centerX, centerY);
    context.rotate(Math.PI);
    context.translate(-centerX, -centerY);
  }
  if (region.kind === "image") {
    if (image !== null) context.drawImage(image, box.x, box.y, box.width, box.height);
  } else if (region.kind === "icon") {
    drawIcon(
      context,
      input.definition,
      face,
      input.attributes,
      layout,
      region,
      box,
      scale,
      iconIndex,
    );
  } else if (region.kind === "field") {
    drawField(context, layout, face, input.attributes, region, box, scale);
  } else {
    const text = region.kind === "title" ? face.title : face.text;
    const color = colourFor(layout, face, input.attributes, region, undefined);
    drawText(context, text, box, textOptions(region, scale, color, region.kind === "title"));
  }
  context.restore();
}

function largestRegion(
  layout: CardFaceLayoutDefinition,
  kind: "title" | "field",
): CardRegionDefinition | null {
  let selected: CardRegionDefinition | null = null;
  let largest = -1;
  for (const region of layout.regions) {
    if (region.kind !== kind) continue;
    const size = millimetres(region);
    if (size > largest) {
      selected = region;
      largest = size;
    }
  }
  return selected;
}

function drawSmallCard(
  context: CanvasRenderingContext2D,
  input: DrawCardInput,
  face: CardFace,
  layout: CardFaceLayoutDefinition,
  scale: number,
): void {
  const title = largestRegion(layout, "title");
  const field = largestRegion(layout, "field");
  const padding = Math.max(0, Math.min(4, input.box.width * 0.06, input.box.height * 0.06));
  const titleSize = title === null ? 0 : Math.max(12, millimetres(title) * scale);
  const fieldSize = field === null ? 0 : Math.max(12, millimetres(field) * scale);
  const fieldValue =
    field === null ? null : resolveFieldValue(layout, face, input.attributes, field);
  const symbol = fieldValue?.symbol ?? null;
  const symbolSize = symbol === null ? 0 : fieldSize;
  const gap = 2;
  const bottom = input.box.y + input.box.height;
  let fieldY = padding;
  if (title !== null && titleSize * 1.2 <= input.box.height - padding) {
    const titleColor = colourFor(layout, face, input.attributes, title, undefined);
    const available = input.box.width - padding * 2 - (symbol === null ? 0 : symbolSize + gap);
    const titleBox = {
      x: input.box.x + padding,
      y: input.box.y + padding,
      width: Math.max(0, available),
      height: titleSize * 1.2,
    };
    drawText(context, face.title, titleBox, textOptions(title, scale, titleColor, true, titleSize));
    if (symbol !== null && fieldValue !== null) {
      setFont(context, titleSize, title.style?.weight ?? "regular");
      const measured = Math.min(context.measureText(face.title).width, titleBox.width);
      const symbolX = titleBox.x + measured + gap;
      const symbolY = input.box.y + padding + Math.max(0, (titleSize * 1.2 - symbolSize) / 2);
      if (symbolX + symbolSize <= input.box.x + input.box.width && symbolY + symbolSize <= bottom) {
        drawSymbol(
          context,
          symbol,
          { x: symbolX, y: symbolY, width: symbolSize, height: symbolSize },
          fieldValue.color,
        );
      }
    }
    if (symbol === null) fieldY = padding + titleSize * 1.2 + gap;
  }
  if (field === null || fieldValue === null) return;
  if (symbol !== null) {
    if (title === null && fieldSize <= input.box.height - padding) {
      drawSymbol(
        context,
        symbol,
        {
          x: input.box.x + padding,
          y: input.box.y + padding,
          width: fieldSize,
          height: fieldSize,
        },
        fieldValue.color,
      );
    }
    return;
  }
  if (fieldValue.text === null) return;
  const fieldBox = {
    x: input.box.x + padding,
    y: input.box.y + fieldY,
    width: input.box.width - padding * 2,
    height: fieldSize * 1.2,
  };
  if (fieldBox.y + fieldBox.height > bottom || fieldBox.width <= 0) return;
  drawText(
    context,
    fieldValue.text,
    fieldBox,
    textOptions(field, scale, fieldValue.color, true, fieldSize),
  );
}

/** Draw a card definition into a pixel rectangle. */
export function drawCard(context: CanvasRenderingContext2D, input: DrawCardInput): void {
  const appearance = input.definition.appearance;
  if (appearance?.kind !== "card" || input.box.width <= 0 || input.box.height <= 0) return;
  const face = input.side === "back" ? appearance.back : appearance.front;
  const layout = input.cardLayouts?.find((candidate) => candidate.id === face.layoutId);
  const scale = input.box.width / Math.max(input.definition.size.width, 0.001);
  const radius = drawBody(context, face, input.box, scale);
  context.save();
  roundedRect(context, input.box, radius);
  context.clip();
  drawPattern(context, face, input.box, scale, input.palette);
  if (layout !== undefined) {
    const needsImage =
      face.image !== null && layout.regions.some((region) => region.kind === "image");
    const image = needsImage ? loadImage(face.image ?? "", () => drawCard(context, input)) : null;
    if (input.box.width < 48) {
      drawSmallCard(context, input, face, layout, scale);
    } else {
      let iconIndex = 0;
      for (const region of layout.regions) {
        if (region.kind === "icon" && input.showIcons === false) continue;
        drawRegion(context, input, face, layout, region, scale, image, iconIndex);
        if (region.kind === "icon") iconIndex += 1;
      }
    }
  }
  context.restore();
  drawEdge(context, input.box, radius);
}

/** Draw only the public surface of a hidden card, never its front or text. */
export function drawHiddenCard(
  context: CanvasRenderingContext2D,
  back: CardFace,
  box: Box,
  palette: TablePalette,
): void {
  if (box.width <= 0 || box.height <= 0) return;
  const redraw = () => drawHiddenCard(context, back, box, palette);
  const radius = drawBody(context, back, box, box.width / 63.5);
  context.save();
  roundedRect(context, box, radius);
  context.clip();
  drawPattern(context, back, box, box.width / 63.5, palette);
  if (back.image !== null && back.image.length > 0) {
    const image = loadImage(back.image, redraw);
    if (image !== null) context.drawImage(image, box.x, box.y, box.width, box.height);
  }
  context.restore();
  drawEdge(context, box, radius);
}

export function cardName(definition: ComponentDefinition): string {
  if (definition.name) return definition.name;
  const appearance = definition.appearance;
  if (appearance?.kind === "card" && appearance.front.title) return appearance.front.title;
  return "Card";
}
