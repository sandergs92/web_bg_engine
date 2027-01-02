import type { Box } from "./layout.js";
import { tokens } from "../theme/tokens.js";

export const PILE_BADGE_FONT_SIZE = 12;
export const PILE_BADGE_MARGIN = 2;

export interface PileBadgeSize {
  width: number;
  height: number;
  fontSize: number;
}

export interface PileBadgeOverhang {
  top: number;
  right: number;
  bottom: number;
}

export type BadgeMeasure = (text: string, size: number, bold: boolean) => number;

/** The one badge size used by both canvas drawing and map-region footprints. */
export function pileBadgeSize(text: string, measure: BadgeMeasure): PileBadgeSize {
  const fontSize = PILE_BADGE_FONT_SIZE;
  const height = Math.max(16, tokens.tableStage.cellCountHeight + 2);
  const width = Math.max(tokens.tableStage.cellCountWidth, measure(text, fontSize, true) + 8);
  return { width, height, fontSize };
}

/**
 * Place a count badge without shrinking its text. Figure badges overhang the
 * lower-right corner; only their intersection with the figure is coverage.
 */
export function pileBadgeBox(
  box: Box,
  width: number,
  height: number,
  figure: boolean,
  margin: number,
): Box {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  if (!figure) {
    return {
      x: right - width / 2,
      y: box.y - height / 2,
      width,
      height,
    };
  }
  const inset = Math.max(0, margin);
  let overlapWidth = Math.max(0, Math.min(width - inset, box.width));
  let overlapHeight = Math.max(0, Math.min(height - inset, box.height));
  const coverage = overlapWidth * overlapHeight;
  const limit = Math.max(0, (box.width * box.height) / 4);
  if (coverage > limit && coverage > 0) {
    const factor = Math.sqrt(limit / coverage);
    overlapWidth *= factor;
    overlapHeight *= factor;
  }
  return {
    x: right - overlapWidth,
    y: bottom - overlapHeight,
    width,
    height,
  };
}

/** Screen-pixel room outside a figure that its badge needs. */
export function pileBadgeOverhang(
  box: Box,
  width: number,
  height: number,
  figure: boolean,
  margin: number,
): PileBadgeOverhang {
  const badge = pileBadgeBox(box, width, height, figure, margin);
  return {
    top: Math.max(0, box.y - badge.y),
    right: Math.max(0, badge.x + badge.width - (box.x + box.width)),
    bottom: Math.max(0, badge.y + badge.height - (box.y + box.height)),
  };
}
