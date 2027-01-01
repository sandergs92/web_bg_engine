import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  CardSide,
  ComponentDefinition,
  JsonValue,
  Project,
  SymbolReference,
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
import { NAMED_COLOURS } from "./primitives.js";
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
  /** Clause text must fit completely rather than being ellipsized. */
  fitAll?: boolean;
}

interface RegionValue {
  text: string | null;
  symbol: SymbolReference | null;
  color: string;
}

interface RegionDrawResult {
  text: boolean;
  symbol: boolean;
}

type RegionContent = "text" | "symbol" | null;

type Rgb = [number, number, number];

function rgb(color: string): Rgb | null {
  const named = NAMED_COLOURS[color.toLowerCase()];
  const value = named ?? color;
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value);
  if (hex !== null) {
    const raw = hex[1]!;
    const expanded =
      raw.length === 3
        ? raw
            .split("")
            .map((character) => character + character)
            .join("")
        : raw;
    return [
      Number.parseInt(expanded.slice(0, 2), 16),
      Number.parseInt(expanded.slice(2, 4), 16),
      Number.parseInt(expanded.slice(4, 6), 16),
    ];
  }
  const parts = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(value);
  if (parts === null) return null;
  return [Number(parts[1]), Number(parts[2]), Number(parts[3])];
}

function luminance(color: Rgb): number {
  const channels = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastColour(
  context: CanvasRenderingContext2D,
  color: string,
  background: string = cardColors.background,
  faded = false,
): string {
  let channels = rgb(color);
  if (channels === null) {
    context.save();
    context.fillStyle = color;
    const normalized = context.fillStyle;
    context.restore();
    if (typeof normalized === "string") channels = rgb(normalized);
  }
  if (channels === null) return "#000000";
  if (faded) {
    const sourcePaper = rgb(background) ?? [255, 255, 255];
    const whitePaper = rgb(cardColors.background) ?? [255, 255, 255];
    const paper = sourcePaper.map(
      (channel, index) => channel * 0.45 + (whitePaper[index] ?? 255) * 0.55,
    );
    channels = channels.map(
      (channel, index) => channel * 0.45 + (paper[index] ?? 255) * 0.55,
    ) as Rgb;
  }
  const light = luminance(channels);
  const blackContrast = (light + 0.05) / 0.05;
  const whiteContrast = 1.05 / (light + 0.05);
  return blackContrast >= whiteContrast ? "#000000" : "#FFFFFF";
}

function fillRegion(
  context: CanvasRenderingContext2D,
  box: Box,
  color: string,
  faded: boolean,
): void {
  context.save();
  if (faded) context.globalAlpha *= 0.45;
  context.fillStyle = color;
  context.fillRect(box.x, box.y, box.width, box.height);
  context.restore();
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
  const valueSymbol = symbolForValue(value);
  const automaticSymbol =
    style?.symbol === undefined && style?.text === undefined ? valueSymbol : null;
  const symbol = style?.symbol ?? automaticSymbol;
  const text = symbol === null ? (style?.text ?? plainValue(value)) : null;
  const fallbackSymbol =
    valueSymbol ?? (symbol !== null && isSymbol(symbol) ? symbol : null);
  const fallback =
    fallbackSymbol !== null ? symbolColour(fallbackSymbol) : cardColors.text;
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
  if (options.fitAll === true) {
    const minimum = Math.max(0.1, options.minimumScreenSize ?? 9);
    let size = options.size;
    for (let attempt = 0; attempt < 200 && size >= minimum - 0.001; attempt += 1) {
      setFont(context, size, options.weight);
      const wrapped = wrapText(context, text, box.width);
      const tooWide = wrapped.some((line) => context.measureText(line).width > box.width);
      const lineHeight = size * 1.2;
      if (!tooWide && wrapped.length * lineHeight <= box.height + 0.001) {
        return { lines: wrapped, size };
      }
      size -= 0.1;
    }
    return { lines: [], size: Math.max(0, size) };
  }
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
): boolean {
  const layout = layoutText(context, text, box, options);
  const minimumScreenSize = options.minimumScreenSize ?? 7;
  if (layout.lines.length === 0 || (layout.size < minimumScreenSize && !options.allowTiny)) {
    return false;
  }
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
  return true;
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
export function clauseParagraphs(definition: ComponentDefinition, project: Project): string[] {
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
  nameSize: number,
): TextOptions {
  return {
    ...textOptions(region, scale, color, false),
    size: nameSize,
    minimumSize: 9,
    minimumScreenSize: 9,
    fitAll: true,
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
): boolean {
  setFont(context, options.size, options.weight);
  const space = context.measureText(" ").width;
  if (context.measureText(`${label} ${value}`).width <= box.width) {
    const labelWidth = context.measureText(`${label} `).width;
    const labelDrawn = drawText(
      context,
      label,
      { ...box, width: labelWidth },
      { ...options, align: "left" },
    );
    const valueDrawn = drawText(
      context,
      value,
      { ...box, x: box.x + labelWidth, width: box.width - labelWidth },
      { ...options, align: "left" },
    );
    return labelDrawn || valueDrawn;
  }
  const valueFits = context.measureText(value).width <= box.width;
  const valueText = valueFits ? value : ellipsize(context, value, box.width);
  const valueWidth = context.measureText(valueText).width;
  const labelWidth = box.width - valueWidth - space;
  if (labelWidth <= 0) return drawText(context, valueText, box, options);
  const labelText = ellipsize(context, label, labelWidth);
  if (labelText.length === 0) return drawText(context, valueText, box, options);
  const labelDrawn = drawText(
    context,
    labelText,
    { ...box, width: labelWidth },
    { ...options, align: "left" },
  );
  const valueDrawn = drawText(
    context,
    valueText,
    { ...box, x: box.x + labelWidth + space, width: valueWidth },
    { ...options, align: "left" },
  );
  return labelDrawn || valueDrawn;
}

function drawField(
  context: CanvasRenderingContext2D,
  layout: CardFaceLayoutDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
  region: CardRegionDefinition,
  box: Box,
  scale: number,
  colorOverride?: string,
): RegionContent {
  const value = resolveFieldValue(layout, face, attributes, region);
  const color = colorOverride ?? value.color;
  if (value.symbol !== null) {
    drawSymbol(
      context,
      value.symbol,
      symbolBox(box, region.style?.align ?? "left", region.style?.valign ?? "top"),
      color,
    );
    return "symbol";
  }
  if (value.text === null) return null;
  const label = automaticRegionLabel(layout, region);
  const options = textOptions(region, scale, color, true);
  if (label !== null) {
    return drawLabelAndValue(context, label, value.text, box, options) ? "text" : null;
  }
  return drawText(context, value.text, box, options) ? "text" : null;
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
  colorOverride?: string,
): RegionContent {
  const slotted = face.icons[iconIndex];
  const referenced =
    region.fieldAttributeId === null
      ? undefined
      : definition.icons.find((icon) => icon.id === region.fieldAttributeId);
  const icon = definition.icons.find((candidate) => candidate.id === slotted) ?? referenced;
  const name = icon?.name ?? slotted;
  const picture = icon?.picture;
  if (name === undefined && picture === undefined) return null;
  const color = colorOverride ?? colourFor(layout, face, attributes, region, undefined);
  const symbol = picture ?? name;
  if (symbol !== undefined && (picture !== undefined || isSymbol(symbol))) {
    drawSymbol(
      context,
      symbol,
      symbolBox(box, region.style?.align ?? "left", region.style?.valign ?? "top"),
      color,
    );
    return "symbol";
  }
  return name === undefined
    ? null
    : drawText(context, name, box, textOptions(region, scale, color, false))
      ? "text"
      : null;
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
): RegionDrawResult {
  const result: RegionDrawResult = { text: false, symbol: false };
  const original = regionBox(input.box, region, scale);
  const box = intersection(input.box, original);
  if (box === null) return result;
  const fieldValue =
    region.kind === "field" ? resolveFieldValue(layout, face, input.attributes, region) : null;
  const fillColor =
    region.style?.fill === true
      ? (fieldValue?.color ?? colourFor(layout, face, input.attributes, region, undefined))
      : null;
  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
  if (fillColor !== null) fillRegion(context, box, fillColor, input.look === "faded");
  const paper = face.style?.background ?? cardColors.background;
  const color =
    fillColor !== null
      ? contrastColour(context, fillColor, paper, input.look === "faded")
      : input.look === "faded"
        ? cardColors.text
        : (fieldValue?.color ?? colourFor(layout, face, input.attributes, region, undefined));
  const colorOverride = fillColor === null ? undefined : color;
  if (region.style?.rotate === 180) {
    const centerX = original.x + original.width / 2;
    const centerY = original.y + original.height / 2;
    context.translate(centerX, centerY);
    context.rotate(Math.PI);
    context.translate(-centerX, -centerY);
  }
  let content: RegionContent = null;
  if (region.kind === "image") {
    if (image !== null) drawImageCover(context, image, box);
  } else if (region.kind === "icon") {
    content = drawIcon(
      context,
      input.definition,
      face,
      input.attributes,
      layout,
      region,
      box,
      scale,
      iconIndex,
      colorOverride,
    );
  } else if (region.kind === "field") {
    content = drawField(context, layout, face, input.attributes, region, box, scale, colorOverride);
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
    const nameRegion = layout.regions.find((candidate) => candidate.kind === "title");
    let nameSize =
      nameRegion === undefined ? millimetres(region) * scale : millimetres(nameRegion) * scale;
    if (nameRegion !== undefined && face.title.length > 0) {
      const nameBox = intersection(input.box, regionBox(input.box, nameRegion, scale));
      if (nameBox !== null) {
        nameSize = layoutText(context, face.title, nameBox, {
          ...textOptions(nameRegion, scale, color, true),
          fitAll: true,
          minimumScreenSize: 6,
        }).size;
      }
    }
    const options = fromClauses
      ? clauseTextOptions(region, scale, color, nameSize)
      : region.kind === "title"
        ? {
            ...textOptions(region, scale, color, true),
            fitAll: true,
            minimumScreenSize: 6,
          }
        : textOptions(region, scale, color, false);
    content = drawText(context, text, box, options) ? "text" : null;
  }
  if (content === "text") result.text = true;
  if (content === "symbol") result.symbol = true;
  context.restore();
  return result;
}

/** What identifies a card at a glance: its first text field, else its title, and its first symbol. */
function cardIndex(
  layout: CardFaceLayoutDefinition,
  face: CardFace,
  attributes: Readonly<Record<string, JsonValue>>,
): {
  text: RegionValue | null;
  symbol: RegionValue | null;
  textRegion: CardRegionDefinition | null;
  symbolRegion: CardRegionDefinition | null;
} {
  let text: RegionValue | null = null;
  let symbol: RegionValue | null = null;
  let textRegion: CardRegionDefinition | null = null;
  let symbolRegion: CardRegionDefinition | null = null;
  for (const region of layout.regions) {
    if (region.kind !== "field") continue;
    const value = resolveFieldValue(layout, face, attributes, region);
    if (value.symbol !== null) {
      if (symbol === null) symbolRegion = region;
      symbol ??= value;
    } else if (value.text !== null && value.text.length > 0 && text === null) {
      text = value;
      textRegion = region;
    }
  }
  const title = layout.regions.find((region) => region.kind === "title");
  if (text === null && title !== undefined && face.title.length > 0) {
    text = {
      text: face.title,
      symbol: null,
      color: colourFor(layout, face, attributes, title, undefined),
    };
    textRegion = title;
  }
  return { text, symbol, textRegion, symbolRegion };
}

const SMALL_TEXT_PX = 14;

function compactTextSize(context: CanvasRenderingContext2D, text: string, width: number): number {
  let size = SMALL_TEXT_PX;
  setFont(context, size, "bold");
  while (size > 8 && context.measureText(text).width > width) {
    size -= 0.5;
    setFont(context, size, "bold");
  }
  return size;
}

interface CompactBand {
  box: Box;
  size: number;
}

/** The largest part of a small card's height that a band may take. */
const COMPACT_BAND_SHARE = 0.5;

/** Fit a whole compact value into a band; a low band grows with its value. */
function compactBand(
  context: CanvasRenderingContext2D,
  text: string,
  region: Box,
  card: Box,
): CompactBand | null {
  const cardPadding = Math.min(4, card.width * 0.08);
  const available = Math.max(
    0,
    Math.min(card.width - 2 * cardPadding, card.x + card.width - cardPadding - region.x),
  );
  const bandWidth = Math.max(region.width, available);
  const width = Math.max(0, bandWidth - 2);
  const tallest = Math.max(region.height, card.height * COMPACT_BAND_SHARE);
  let size = Math.min(SMALL_TEXT_PX, (tallest - 2) / 1.2);
  setFont(context, size, "bold");
  while (size > 6 && context.measureText(text).width > width) {
    size = Math.max(6, size - 0.5);
    setFont(context, size, "bold");
  }
  if (size < 6 || context.measureText(text).width > width + 0.001) return null;
  const height = Math.max(region.height, size * 1.2 + 2);
  const middle = region.y + region.height / 2;
  const y = Math.min(Math.max(card.y, middle - height / 2), card.y + card.height - height);
  return { box: { x: region.x, y, width: bandWidth, height }, size };
}

/** A band is the filled region of the value itself, or one that lies under it. */
function carriesText(band: CardRegionDefinition, text: CardRegionDefinition | null): boolean {
  if (text === null) return false;
  if (band === text) return true;
  const x = text.x + text.width / 2;
  const y = text.y + text.height / 2;
  return x >= band.x && x <= band.x + band.width && y >= band.y && y <= band.y + band.height;
}

/** Below 48 px only the index is drawn: a whole value in its band, then its symbol. */
function drawSmallCard(
  context: CanvasRenderingContext2D,
  input: DrawCardInput,
  face: CardFace,
  layout: CardFaceLayoutDefinition,
): void {
  const { box } = input;
  const scale = box.width / Math.max(input.definition.size.width, 0.001);
  const faded = input.look === "faded";
  const paper = face.style?.background ?? cardColors.background;
  const indexed = cardIndex(layout, face, input.attributes);
  let band: (CompactBand & { color: string }) | null = null;
  let indexedFill: { box: Box; color: string } | null = null;
  for (const region of layout.regions) {
    if (region.style?.fill !== true) continue;
    const original = regionBox(input.box, region, scale);
    const clipped = intersection(input.box, original);
    if (clipped === null) continue;
    const color = colourFor(layout, face, input.attributes, region, undefined);
    const carries = carriesText(region, indexed.textRegion);
    if (carries) indexedFill = { box: clipped, color };
    const fitted =
      carries && indexed.text?.text != null
        ? compactBand(context, indexed.text.text, clipped, input.box)
        : null;
    if (fitted !== null) {
      band = { ...fitted, color };
      fillRegion(context, fitted.box, color, faded);
    } else {
      fillRegion(context, clipped, color, faded);
    }
  }
  const padding = Math.min(4, box.width * 0.08);
  let y = box.y + padding;
  if (band !== null && indexed.text?.text != null) {
    const color = contrastColour(context, band.color, paper, faded);
    setFont(context, band.size, "bold");
    context.fillStyle = color;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(
      indexed.text.text,
      band.box.x + band.box.width / 2,
      band.box.y + band.box.height / 2,
    );
    y = band.box.y + band.box.height + 2;
  } else if (indexed.text?.text != null && box.height >= SMALL_TEXT_PX + 2 * padding) {
    const size = compactTextSize(context, indexed.text.text, box.width - 2 * padding);
    const color = faded
      ? cardColors.text
      : indexedFill === null
        ? indexed.text.color
        : contrastColour(context, indexedFill.color, paper, false);
    setFont(context, size, "bold");
    context.fillStyle = color;
    context.textAlign = "left";
    context.textBaseline = "top";
    context.fillText(
      ellipsize(context, indexed.text.text, box.width - 2 * padding),
      box.x + padding,
      y,
    );
    y += size + 2;
  }
  if (indexedFill !== null && band === null) {
    y = Math.max(y, indexedFill.box.y + indexedFill.box.height + 2);
  }
  if (indexed.symbol === null || indexed.symbol.symbol === null) return;
  const size = Math.min(SMALL_TEXT_PX, box.width - 2 * padding);
  if (y + size > box.y + box.height) return;
  const color = indexed.symbolRegion?.style?.fill === true
    ? contrastColour(context, indexed.symbol.color, paper, faded)
    : indexed.symbol.color;
  drawSymbol(
    context,
    indexed.symbol.symbol,
    { x: box.x + padding, y, width: size, height: size },
    color,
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
