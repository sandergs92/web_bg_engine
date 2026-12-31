import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  CardSide,
  ComponentDefinition,
  JsonValue,
  Project,
  SymbolName,
  ValueStyle,
} from "@web-bg/engine";
import { cardColors } from "../../theme/palette.js";
import type { TablePalette } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { Box } from "../layout.js";
import {
  automaticRegionLabel,
  cardDrawing,
  defaultBackFace,
  drawingAttributes,
  regionStyle,
  symbolColour,
  symbolForValue,
} from "./defaults.js";
import { drawImageCover, getImage } from "./images.js";
import { drawSymbol, isSymbol } from "./symbols.js";

export interface DrawCardInput {
  definition: ComponentDefinition;
  attributes: Readonly<Record<string, JsonValue>>;
  project: Project;
  side: CardSide;
  box: Box;
  palette: TablePalette;
  showIcons?: boolean;
  look?: "faded";
}

interface TextOptions {
  size: number;
  minimumSize: number;
  weight: "regular" | "bold";
  align: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  color: string;
  allowTiny: boolean;
  minimumScreenSize?: number;
}

interface RegionValue {
  text: string | null;
  symbol: SymbolName | null;
  color: string;
}

function millimetres(region: CardRegionDefinition): number {
  return regionStyle(region).size;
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
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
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
  fallback: string = cardColors.text,
): string {
  const colorBy = region.style?.colorBy;
  if (colorBy !== undefined) {
    const value = effectiveValue(face, attributes, colorBy);
    const style = value === undefined ? undefined : styleFor(layout, colorBy, value);
    if (style?.color !== undefined) return style.color;
    const symbol = symbolForValue(value);
    if (symbol !== null && (layout as { automatic?: true }).automatic === true) {
      return symbolColour(symbol);
    }
  }
  return ownStyle?.color ?? region.style?.color ?? fallback;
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
  const automaticSymbol =
    style?.symbol === undefined && style?.text === undefined ? symbolForValue(value) : null;
  const symbol = style?.symbol ?? automaticSymbol;
  const text = symbol === null ? (style?.text ?? plainValue(value)) : null;
  const fallback = symbol === null ? cardColors.text : symbolColour(symbol);
  return { text, symbol, color: colourFor(layout, face, attributes, region, style, fallback) };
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
  const minimumScreenSize = options.minimumScreenSize ?? 7;
  if (layout.lines.length === 0 || (layout.size < minimumScreenSize && !options.allowTiny)) return;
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
    weight: regionStyle(region).weight,
    align: regionStyle(region).align,
    valign: regionStyle(region).valign,
    color,
    allowTiny,
  };
}

function fillTextPattern(pattern: string, parameters: Record<string, JsonValue>): string {
  return pattern.replace(/\{([^{}]+)\}/g, (_placeholder, key: string) => {
    const value = parameters[key];
    if (value === undefined || value === null) return "";
    return typeof value === "string" ? value : String(value);
  });
}

/** Clause source text is player-facing; a mapped template is only a fallback. */
export function clauseParagraphs(
  definition: ComponentDefinition,
  project: Project,
): string[] {
  return definition.clauses
    .map((clause) => {
      if (clause.sourceText.length > 0) return clause.sourceText;
      if (clause.effectTemplateId === null) return "";
      const template = project.effectTemplates.find(
        (candidate) => candidate.id === clause.effectTemplateId,
      );
      return template === undefined ? "" : fillTextPattern(template.textPattern, clause.parameters);
    })
    .filter((text) => text.length > 0);
}

export function clauseText(definition: ComponentDefinition, project: Project): string {
  return clauseParagraphs(definition, project).join("\n");
}

function clauseTextOptions(
  region: CardRegionDefinition,
  scale: number,
  color: string,
): TextOptions {
  return {
    ...textOptions(region, scale, color, false),
    size: 3.4 * scale,
    minimumSize: 2.2 * scale,
    minimumScreenSize: 9,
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
  faded = false,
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
  if (faded) {
    context.save();
    context.globalAlpha *= 0.55;
    context.fillStyle = cardColors.background;
    roundedRect(context, box, radius);
    context.fill();
    context.restore();
  }
  return radius;
}

function drawEdge(
  context: CanvasRenderingContext2D,
  box: Box,
  radius: number,
  faded = false,
): void {
  context.save();
  context.strokeStyle = cardColors.edge;
  context.lineWidth = 1;
  if (faded) context.setLineDash([4, 3]);
  roundedRect(context, box, radius);
  context.stroke();
  context.restore();
}

function drawLabelAndValue(
  context: CanvasRenderingContext2D,
  label: string,
  value: string,
  box: Box,
  options: TextOptions,
): void {
  setFont(context, options.size, options.weight);
  const space = context.measureText(" ").width;
  if (context.measureText(`${label} ${value}`).width <= box.width) {
    const labelWidth = context.measureText(`${label} `).width;
    drawText(context, label, { ...box, width: labelWidth }, { ...options, align: "left" });
    drawText(
      context,
      value,
      { ...box, x: box.x + labelWidth, width: box.width - labelWidth },
      { ...options, align: "left" },
    );
    return;
  }
  const valueFits = context.measureText(value).width <= box.width;
  const valueText = valueFits ? value : ellipsize(context, value, box.width);
  const valueWidth = context.measureText(valueText).width;
  const labelWidth = box.width - valueWidth - space;
  if (labelWidth <= 0) {
    drawText(context, valueText, box, options);
    return;
  }
  const labelText = ellipsize(context, label, labelWidth);
  if (labelText.length === 0) {
    drawText(context, valueText, box, options);
    return;
  }
  drawText(context, labelText, { ...box, width: labelWidth }, { ...options, align: "left" });
  drawText(
    context,
    valueText,
    { ...box, x: box.x + labelWidth + space, width: valueWidth },
    { ...options, align: "left" },
  );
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
    const label = automaticRegionLabel(layout, region);
    const options = textOptions(region, scale, value.color, true);
    if (label !== null) {
      drawLabelAndValue(context, label, value.text, box, options);
      return;
    }
    drawText(context, value.text, box, options);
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
    if (image !== null) drawImageCover(context, image, box);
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
    const fromClauses =
      region.kind === "text" &&
      input.side === "front" &&
      face.text.length === 0 &&
      input.definition.clauses.length > 0;
    const text = fromClauses
      ? clauseText(input.definition, input.project)
      : region.kind === "title"
        ? face.title
        : face.text;
    const color = input.look === "faded"
      ? cardColors.text
      : colourFor(layout, face, input.attributes, region, undefined);
    const options = fromClauses
      ? clauseTextOptions(region, scale, color)
      : textOptions(region, scale, color, region.kind === "title");
    drawText(context, text, box, options);
  }
  context.restore();
}

/** What identifies a card at a glance: its first text field, else its title, and its first symbol. */
function cardIndex(
  layout: CardFaceLayoutDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
): { text: RegionValue | null; symbol: RegionValue | null } {
  let text: RegionValue | null = null;
  let symbol: RegionValue | null = null;
  for (const region of layout.regions) {
    if (region.kind !== "field") continue;
    const value = resolveFieldValue(layout, face, attributes, region);
    if (value.symbol !== null) symbol ??= value;
    else if (value.text !== null && value.text.length > 0) text ??= value;
  }
  const title = layout.regions.find((region) => region.kind === "title");
  if (text === null && title !== undefined && face.title.length > 0) {
    text = {
      text: face.title,
      symbol: null,
      color: colourFor(layout, face, attributes, title, undefined),
    };
  }
  return { text, symbol };
}

const SMALL_TEXT_PX = 14;

/** Below 48 px only the index is drawn: the text at the top left and the symbol under it. */
function drawSmallCard(
  context: CanvasRenderingContext2D,
  input: DrawCardInput,
  face: CardFace,
  layout: CardFaceLayoutDefinition,
): void {
  const { box } = input;
  const { text: indexedText, symbol } = cardIndex(layout, face, input.attributes);
  const text = input.look === "faded" && indexedText !== null
    ? { ...indexedText, color: cardColors.text }
    : indexedText;
  const padding = Math.min(4, box.width * 0.08);
  let y = box.y + padding;
  if (text !== null && text.text !== null && box.height >= SMALL_TEXT_PX + 2 * padding) {
    setFont(context, SMALL_TEXT_PX, "bold");
    context.fillStyle = text.color;
    context.textAlign = "left";
    context.textBaseline = "top";
    context.fillText(ellipsize(context, text.text, box.width - 2 * padding), box.x + padding, y);
    y += SMALL_TEXT_PX + 2;
  }
  if (symbol === null || symbol.symbol === null) return;
  const size = Math.min(SMALL_TEXT_PX, box.width - 2 * padding);
  if (y + size > box.y + box.height) return;
  drawSymbol(
    context,
    symbol.symbol,
    { x: box.x + padding, y, width: size, height: size },
    symbol.color,
  );
}

/** Draw a card definition into a pixel rectangle. */
export function drawCard(context: CanvasRenderingContext2D, input: DrawCardInput): void {
  const attributes = drawingAttributes(input.definition, input.attributes);
  const resolvedInput = { ...input, attributes };
  const drawing = cardDrawing(input.definition, input.project, attributes, input.side);
  if (drawing === null || input.box.width <= 0 || input.box.height <= 0) return;
  const { face, layout } = drawing;
  const scale = input.box.width / Math.max(input.definition.size.width, 0.001);
  const faded = input.look === "faded";
  const radius = drawBody(context, face, input.box, scale, faded);
  context.save();
  roundedRect(context, input.box, radius);
  context.clip();
  if (faded) {
    context.save();
    context.globalAlpha *= 0.45;
    drawPattern(context, face, input.box, scale, input.palette);
    context.restore();
  } else {
    drawPattern(context, face, input.box, scale, input.palette);
  }
  const needsImage =
    face.image !== null && layout.regions.some((region) => region.kind === "image");
  const image = needsImage ? getImage(face.image ?? "") : null;
  if (input.box.width < 48) {
    drawSmallCard(context, resolvedInput, face, layout);
  } else {
    let iconIndex = 0;
    for (const region of layout.regions) {
      if (region.kind === "icon" && input.showIcons === false) continue;
      drawRegion(context, resolvedInput, face, layout, region, scale, image, iconIndex);
      if (region.kind === "icon") iconIndex += 1;
    }
  }
  context.restore();
  drawEdge(context, input.box, radius, faded);
}

/** Draw only the public surface of a hidden card, never its front or text. */
export function drawHiddenCard(
  context: CanvasRenderingContext2D,
  back: CardFace,
  box: Box,
  palette: TablePalette,
  project: Project,
): void {
  if (box.width <= 0 || box.height <= 0) return;
  const face = defaultBackFace(back, project);
  const radius = drawBody(context, face, box, box.width / 63.5);
  context.save();
  roundedRect(context, box, radius);
  context.clip();
  drawPattern(context, face, box, box.width / 63.5, palette);
  if (face.image !== null && face.image.length > 0) {
    const image = getImage(face.image);
    if (image !== null) drawImageCover(context, image, box);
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
