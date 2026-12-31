import type { Point } from "@web-bg/engine";
import { tokens } from "../../theme/tokens.js";
import type { Box } from "../layout.js";

export const NAMED_COLOURS: Readonly<Record<string, string>> = {
  black: "#000000",
  white: "#FFFFFF",
  red: "#FF0000",
  green: "#008000",
  blue: "#0000FF",
  yellow: "#FFFF00",
  cyan: "#00FFFF",
  aqua: "#00FFFF",
  magenta: "#FF00FF",
  fuchsia: "#FF00FF",
  gray: "#808080",
  grey: "#808080",
  orange: "#FFA500",
  purple: "#800080",
  pink: "#FFC0CB",
  brown: "#A52A2A",
  teal: "#008080",
  navy: "#000080",
  olive: "#808000",
  lime: "#00FF00",
  silver: "#C0C0C0",
  maroon: "#800000",
  gold: "#FFD700",
  indigo: "#4B0082",
  violet: "#EE82EE",
};

export function roundedRect(context: CanvasRenderingContext2D, box: Box, radius: number): void {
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

export function roundedPolygon(
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  radius: number,
): void {
  if (points.length < 3) {
    const box = bounds(points);
    roundedRect(context, box, radius);
    return;
  }
  const entries: Point[] = [];
  const exits: Point[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const previous = points[(index + points.length - 1) % points.length];
    const current = points[index];
    const next = points[(index + 1) % points.length];
    if (previous === undefined || current === undefined || next === undefined) continue;
    const before = distance(previous, current);
    const after = distance(current, next);
    const trim = Math.min(radius, before / 2, after / 2);
    entries.push(towards(current, previous, trim));
    exits.push(towards(current, next, trim));
  }
  const last = exits[exits.length - 1];
  if (last === undefined) return;
  context.beginPath();
  context.moveTo(last.x, last.y);
  for (let index = 0; index < points.length; index += 1) {
    const entry = entries[index];
    const exit = exits[index];
    const current = points[index];
    if (entry === undefined || exit === undefined || current === undefined) continue;
    context.lineTo(entry.x, entry.y);
    context.quadraticCurveTo(current.x, current.y, exit.x, exit.y);
  }
  context.closePath();
}

export function bounds(points: readonly Point[]): Box {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function setFont(
  context: CanvasRenderingContext2D,
  size: number,
  weight: "regular" | "medium" | "semibold" | "bold" = "regular",
): void {
  const numericWeight =
    weight === "bold" ? 700 : weight === "semibold" ? 600 : weight === "medium" ? 500 : 400;
  context.font = `${numericWeight} ${size}px ${tokens.type.fontFamily}`;
}

function distance(first: Point, second: Point): number {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function towards(from: Point, to: Point, amount: number): Point {
  const length = distance(from, to);
  if (length === 0) return { ...from };
  return {
    x: from.x + ((to.x - from.x) / length) * amount,
    y: from.y + ((to.y - from.y) / length) * amount,
  };
}

function channels(colour: string): [number, number, number] | null {
  const match = /^#([0-9a-fA-F]{6})$/.exec(colour);
  if (match?.[1] === undefined) return null;
  const value = match[1];
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

/** Lighten (positive amount) or darken (negative amount) a colour. */
export function shade(colour: string, amount: number): string {
  const named = NAMED_COLOURS[colour.toLowerCase()];
  const source = channels(colour) ?? (named === undefined ? null : channels(named));
  if (source === null) return colour;
  const target = amount >= 0 ? 255 : 0;
  const strength = Math.min(1, Math.abs(amount));
  const result = source.map((channel) =>
    Math.round(channel + (target - channel) * strength)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${result.join("")}`;
}

/** Use canvas colour parsing for named colours not in the small standalone table. */
export function contextShade(
  context: CanvasRenderingContext2D,
  colour: string,
  amount: number,
): string {
  const direct = shade(colour, amount);
  if (
    direct !== colour ||
    channels(colour) !== null ||
    NAMED_COLOURS[colour.toLowerCase()] !== undefined
  ) {
    return direct;
  }
  context.save();
  context.fillStyle = colour;
  const normalized = context.fillStyle;
  context.restore();
  if (typeof normalized !== "string") return colour;
  return shade(normalized, amount);
}
