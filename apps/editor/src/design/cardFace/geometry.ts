import type { CardRegionDefinition, Point, Project, Size, ZoneShape } from "@web-bg/engine";

import type { Box } from "../../table/geometry.js";
import { bounds } from "../../table/geometry.js";
import { moveShape, resizeShape, snap, snapResize } from "../canvas/geometry.js";
import type { SnapGuides, SnapTable, SnapTarget } from "../canvas/geometry.js";
import type { CanvasHandle } from "../canvas/types.js";

export const REGION_STEP = 0.5;
export const MIN_REGION_SIZE = 0.5;

const NO_GUIDES: SnapGuides = { vertical: [], horizontal: [] };

export const REGION_LABELS: Record<CardRegionDefinition["kind"], string> = {
  title: "Name",
  text: "Text",
  icon: "Symbol",
  image: "Picture",
  field: "Value",
};

export interface RegionDraft {
  region: CardRegionDefinition;
  guides: SnapGuides;
}

function rectangle(region: CardRegionDefinition): ZoneShape {
  return {
    kind: "rectangle",
    x: region.x,
    y: region.y,
    width: region.width,
    height: region.height,
  };
}

function cardTable(card: Size): SnapTable {
  return { x: 0, y: 0, width: card.width, height: card.height };
}

function roundHalf(value: number): number {
  return Math.round(value / REGION_STEP) * REGION_STEP;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/** Clamp to the card, rounding to half millimetres only when requested. */
export function fitRegion(
  region: CardRegionDefinition,
  card: Size,
  round = true,
): CardRegionDefinition {
  const normalize = (value: number) => (round ? roundHalf(value) : value);
  const width = Math.min(card.width, Math.max(MIN_REGION_SIZE, normalize(region.width)));
  const height = Math.min(card.height, Math.max(MIN_REGION_SIZE, normalize(region.height)));
  const x = clamp(normalize(region.x), 0, Math.max(0, card.width - width));
  const y = clamp(normalize(region.y), 0, Math.max(0, card.height - height));
  return { ...region, x, y, width, height };
}

function fitResizeAxis(
  originalStart: number,
  originalSize: number,
  rawStart: number,
  rawSize: number,
  cardSize: number,
  movingStart: boolean,
  round: boolean,
): { start: number; size: number } {
  const fixedStart = clamp(originalStart, 0, cardSize);
  const fixedEnd = clamp(originalStart + originalSize, 0, cardSize);
  if (movingStart) {
    const start = clamp(
      round ? roundHalf(rawStart) : rawStart,
      0,
      Math.max(0, fixedEnd - MIN_REGION_SIZE),
    );
    return { start, size: Math.max(0, fixedEnd - start) };
  }
  const start = clamp(fixedStart, 0, Math.max(0, cardSize - MIN_REGION_SIZE));
  const end = clamp(
    round ? roundHalf(rawStart + rawSize) : rawStart + rawSize,
    start + MIN_REGION_SIZE,
    cardSize,
  );
  return { start, size: Math.max(0, end - start) };
}

function fitResizedRegion(
  region: CardRegionDefinition,
  raw: Box,
  card: Size,
  handle: CanvasHandle,
  round: boolean,
): CardRegionDefinition {
  const west = handle === "left" || handle === "top-left" || handle === "bottom-left";
  const north = handle === "top" || handle === "top-left" || handle === "top-right";
  const horizontal = fitResizeAxis(
    region.x,
    region.width,
    raw.x,
    raw.width,
    card.width,
    west,
    round,
  );
  const vertical = fitResizeAxis(
    region.y,
    region.height,
    raw.y,
    raw.height,
    card.height,
    north,
    round,
  );
  return {
    ...region,
    x: horizontal.start,
    y: vertical.start,
    width: horizontal.size,
    height: vertical.size,
  };
}

function visibleGuides(region: CardRegionDefinition, guides: SnapGuides): SnapGuides {
  const box: Box = { x: region.x, y: region.y, width: region.width, height: region.height };
  const xs = [box.x, box.x + box.width / 2, box.x + box.width];
  const ys = [box.y, box.y + box.height / 2, box.y + box.height];
  const same = (left: number, right: number) => Math.abs(left - right) < 1e-6;
  return {
    vertical: guides.vertical.filter((guide) => xs.some((value) => same(value, guide))),
    horizontal: guides.horizontal.filter((guide) => ys.some((value) => same(value, guide))),
  };
}

/** Move a region, snapping to other regions and the card before fitting it inside. */
export function moveRegion(
  region: CardRegionDefinition,
  others: readonly CardRegionDefinition[],
  card: Size,
  delta: Point,
  scale: number,
  snapEnabled = true,
): RegionDraft {
  const targets: SnapTarget[] = others.map((item) => rectangle(item));
  let shape = moveShape(rectangle(region), delta);
  let guides: SnapGuides = NO_GUIDES;
  if (snapEnabled) {
    const result = snap(shape, targets, cardTable(card), REGION_STEP, scale);
    shape = result.shape;
    guides = result.guides;
  }
  const next = fitRegion({ ...region, ...bounds(shape) }, card, snapEnabled);
  return { region: next, guides: visibleGuides(next, guides) };
}

/** Resize from an overlay handle without letting the region leave the card. */
export function resizeRegion(
  region: CardRegionDefinition,
  others: readonly CardRegionDefinition[],
  card: Size,
  handle: CanvasHandle,
  delta: Point,
  scale: number,
  snapEnabled = true,
): RegionDraft {
  const targets: SnapTarget[] = others.map((item) => rectangle(item));
  let guides: SnapGuides = NO_GUIDES;
  let shape: ZoneShape;
  if (snapEnabled) {
    const result = snapResize(
      rectangle(region),
      handle,
      delta,
      targets,
      cardTable(card),
      REGION_STEP,
      scale,
      MIN_REGION_SIZE,
    );
    shape = result.shape;
    guides = result.guides;
  } else {
    shape = resizeShape(rectangle(region), handle, delta, MIN_REGION_SIZE);
  }
  const next = fitResizedRegion(region, bounds(shape), card, handle, snapEnabled);
  return { region: next, guides: visibleGuides(next, guides) };
}

/** Regions under a point, topmost first. */
export function regionsAt(
  point: Point,
  regions: readonly CardRegionDefinition[],
): CardRegionDefinition[] {
  return regions
    .filter(
      (region) =>
        point.x >= region.x &&
        point.x <= region.x + region.width &&
        point.y >= region.y &&
        point.y <= region.y + region.height,
    )
    .reverse();
}

/** Topmost region first; a second click on a selected overlap chooses the next one down. */
export function nextRegionAt(
  point: Point,
  regions: readonly CardRegionDefinition[],
  selectedId?: string,
): CardRegionDefinition | null {
  const hits = regionsAt(point, regions);
  if (hits.length === 0) return null;
  if (selectedId === undefined) return hits[0] ?? null;
  const index = hits.findIndex((region) => region.id === selectedId);
  if (index < 0) return hits[0] ?? null;
  return hits[(index + 1) % hits.length] ?? null;
}

export function regionSizeBadge(region: CardRegionDefinition): string {
  const clean = (value: number) => String(Math.round(value * 100) / 100);
  return `${clean(region.width)} × ${clean(region.height)} mm`;
}

/** Replace a region without validating; the edit boundary performs project validation. */
export function replaceCardRegion(
  project: Project,
  faceId: string,
  region: CardRegionDefinition,
): Project {
  return {
    ...project,
    cardLayouts: (project.cardLayouts ?? []).map((face) =>
      face.id === faceId
        ? {
            ...face,
            regions: face.regions.map((candidate) =>
              candidate.id === region.id ? region : candidate,
            ),
          }
        : face,
    ),
  };
}
