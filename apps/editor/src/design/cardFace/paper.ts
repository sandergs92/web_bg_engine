import type {
  CardFace,
  CardFaceStyle,
  CardSide,
  ComponentDefinition,
  Project,
} from "@web-bg/engine";

import { cardColors } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { Scheme } from "../../theme/tokens.js";
import { defaultBackFace } from "../../table/draw/defaults.js";
import { faceUsers } from "./data.js";

function rawPaper(face: CardFace): CardFaceStyle | null {
  if (face.style === undefined) return null;
  return {
    background: face.style.background,
    accent: face.style.accent,
    pattern: face.style.pattern,
  };
}

/** The drawing fallback, kept separate from the stored paper semantics. */
export function paperStyle(
  face: CardFace,
  project: Project,
  side: CardSide,
  scheme: Scheme,
): CardFaceStyle {
  const base = side === "back" ? defaultBackFace(face, project) : face;
  return {
    background: base.style?.background ?? cardColors.background,
    accent: base.style?.accent ?? tokens.schemes[scheme].accent,
    pattern: base.style?.pattern ?? "plain",
  };
}

export function storedPaperKey(face: CardFace): string {
  return JSON.stringify(rawPaper(face));
}

/** Unset and explicitly default paper are different in the project data. */
export function paperKey(face: CardFace): string {
  return storedPaperKey(face);
}

export function majorityPaper(
  project: Project,
  faceId: string,
  side: CardSide,
): { style: CardFaceStyle | null; key: string } | null {
  const users = faceUsers(project, faceId, side);
  const counts = new Map<string, { style: CardFaceStyle | null; count: number }>();
  for (const piece of users) {
    if (piece.appearance?.kind !== "card") continue;
    const face = piece.appearance[side];
    const key = paperKey(face);
    const current = counts.get(key);
    counts.set(key, { style: rawPaper(face), count: (current?.count ?? 0) + 1 });
  }
  let best: { style: CardFaceStyle | null; key: string; count: number } | null = null;
  for (const [key, value] of counts) {
    if (best === null || value.count > best.count) best = { ...value, key };
  }
  return best === null ? null : { style: best.style, key: best.key };
}

export function cardPaperMode(
  project: Project,
  piece: ComponentDefinition,
  side: CardSide,
): "like" | "own" {
  if (piece.appearance?.kind !== "card") return "like";
  const face = piece.appearance[side];
  const majority = majorityPaper(project, face.layoutId, side);
  if (majority === null) return "like";
  return paperKey(face) === majority.key ? "like" : "own";
}
