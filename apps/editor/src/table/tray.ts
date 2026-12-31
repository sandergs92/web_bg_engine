import type { Size } from "@web-bg/engine";
import type { Insets } from "./camera.js";
import type { Box, ZoneLayout } from "./layout.js";
import type { ScreenPiece, ScreenZone } from "./types.js";

const SIDE_MARGIN = 16;
const CARD_GAP = 8;
const CARD_TOP = 28;
const CARD_BOTTOM = 10;
const CARD_SIDE_PADDING = 8;

function rectangle(box: Box): { x: number; y: number }[] {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
}

function desiredCards(zone: ZoneLayout, height: number): Box[] {
  return zone.pieces.map((piece) => {
    const ratio = piece.box.height > 0 ? piece.box.width / piece.box.height : 1;
    return { x: 0, y: 0, width: Math.max(0, ratio * height), height };
  });
}

function scaleCards(cards: Box[], factor: number, tray: Box): Box[] {
  return cards.map((card) => {
    const height = card.height * factor;
    return {
      x: 0,
      y: tray.y + tray.height - CARD_BOTTOM - height,
      width: card.width * factor,
      height,
    };
  });
}

function placeCards(cards: Box[], area: Box, tray: Box): Box[] {
  if (cards.length === 0) return [];
  if (area.width <= 0 || cards.every((card) => card.width === 0 || card.height === 0)) {
    return cards.map((card) => ({
      ...card,
      x: area.x,
      y: tray.y + tray.height - CARD_BOTTOM - card.height,
      width: area.width <= 0 ? 0 : card.width,
    }));
  }
  const naturalWidth = cards.reduce((sum, card) => sum + card.width, 0);
  const naturalTotal = naturalWidth + CARD_GAP * (cards.length - 1);
  if (naturalTotal <= area.width) {
    let x = area.x + (area.width - naturalTotal) / 2;
    return cards.map((card) => {
      const top = Math.min(CARD_TOP, Math.max(0, tray.height - CARD_BOTTOM));
      const placed = { ...card, x, y: tray.y + top };
      x += card.width + CARD_GAP;
      return placed;
    });
  }
  let placed = cards;
  const widest = Math.max(...placed.map((card) => card.width));
  if (widest > area.width) {
    placed = scaleCards(placed, area.width / widest, tray);
  }
  if (placed.length === 1) {
    const card = placed[0];
    if (card === undefined) return [];
    return [{ ...card, x: area.x + (area.width - card.width) / 2 }];
  }
  const width = Math.max(...placed.map((card) => card.width));
  const step = (area.width - width) / (placed.length - 1);
  const right = Math.max(...placed.map((card, index) => index * step + card.width));
  const start = area.x + (area.width - right) / 2;
  return placed.map((card, index) => ({
    ...card,
    x: start + index * step,
    y: tray.y + tray.height - CARD_BOTTOM - card.height,
  }));
}

/** Lay out all hand zones in one docked tray, without using the table camera. */
export function makeTray(
  zones: readonly ZoneLayout[],
  size: Size,
  insets: Insets,
  maxWidth?: number,
  maxHeight?: number,
): { tray: Box | null; zones: ScreenZone[] } {
  if (zones.length === 0) return { tray: null, zones: [] };
  const height = Math.min(maxHeight ?? Number.POSITIVE_INFINITY, size.height < 700 ? 116 : 148);
  const availableWidth = Math.max(0, size.width - insets.left - insets.right - 2 * SIDE_MARGIN);
  const width = Math.min(availableWidth, maxWidth ?? availableWidth);
  const tray: Box = {
    x: insets.left + SIDE_MARGIN + (availableWidth - width) / 2,
    y: size.height - insets.bottom - height,
    width,
    height,
  };
  const segmentWidth = tray.width / zones.length;
  const cardHeight = Math.max(0, tray.height - CARD_TOP - CARD_BOTTOM);
  const result: ScreenZone[] = zones.map((zone, index) => {
    const box: Box = {
      x: tray.x + index * segmentWidth,
      y: tray.y,
      width: segmentWidth,
      height: tray.height,
    };
    const sidePadding = Math.min(CARD_SIDE_PADDING, box.width / 2);
    const area: Box = {
      x: box.x + sidePadding,
      y: tray.y + CARD_TOP,
      width: Math.max(0, box.width - 2 * sidePadding),
      height: cardHeight,
    };
    const trayPieces = zone.pieces.filter((piece) => piece.pileTop !== false);
    const cards = placeCards(
      desiredCards({ ...zone, pieces: trayPieces }, cardHeight),
      area,
      tray,
    );
    const pieces: ScreenPiece[] = zone.pieces.map((piece) => {
      const top =
        piece.pileTop === false
          ? trayPieces.find(
              (candidate) =>
                candidate.pileTop === true && candidate.pile?.key === piece.pile?.key,
            )
          : piece;
      const index = top === undefined ? -1 : trayPieces.indexOf(top);
      return {
        layout: piece,
        box: cards[index] ?? { x: area.x, y: area.y, width: 0, height: 0 },
        tray: true,
      };
    });
    return {
      layout: zone,
      box,
      polygon: rectangle(box),
      cells: [],
      pieces,
      tray: true,
    };
  });
  return { tray, zones: result };
}
