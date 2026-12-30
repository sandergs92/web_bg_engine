import type { Project } from "@web-bg/engine";

export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function quotedNames(message: string): string[] {
  return Array.from(message.matchAll(/"([^"]+)"/g), (match) => match[1]!);
}

function zoneNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  return (project.zoneDefinitions ?? []).find((zone) => ids.includes(zone.id));
}

function pieceNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  return (project.componentDefinitions ?? []).find((piece) => ids.includes(piece.id));
}

function faceNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  return (project.cardLayouts ?? []).find((face) => ids.includes(face.id));
}

function attributeNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  for (const piece of project.componentDefinitions ?? []) {
    const attribute = piece.attributes.find((candidate) => ids.includes(candidate.id));
    if (attribute !== undefined) return attribute;
  }
  return undefined;
}

function withName(name: string | undefined, fallback: string, id?: string): string {
  if (name === undefined || name.trim() === "" || name === id) return fallback;
  return ` “${name}”`;
}

/** Said when no plain sentence describes the diagnostic. */
export const generalError = "That change is not possible here.";

/** Translate engine diagnostics without exposing internal IDs to designers. */
export function plainError(cause: unknown, project: Project): string {
  const message = errorMessage(cause);
  const zone = zoneNamed(project, message);
  const piece = pieceNamed(project, message);
  const face = faceNamed(project, message);
  const zoneName = withName(zone?.name, "", zone?.id);
  const pieceName = withName(piece?.name, "", piece?.id);
  const faceName = withName(
    face?.name ?? (piece?.appearance?.kind === "card" ? piece.name : undefined),
    "",
    face?.id ?? piece?.id,
  );
  const attribute = attributeNamed(project, message);
  const attributeName = withName(attribute?.name, "", attribute?.id);

  if (/at least three points|polygon.*points.*(?:three|3)|points.*at least/i.test(message)) {
    return `A free shape needs at least three points${zoneName}.`;
  }
  if (/cell.*outside.*grid|outside.*grid.*cell|grid.*cell.*outside/i.test(message)) {
    return `That piece${pieceName} is in a cell outside the grid${zoneName}.`;
  }
  if (/quantity.*(?:exceeded|below)|supply|more pieces|layout instances/i.test(message)) {
    return `There are more${pieceName ? `${pieceName} pieces` : " pieces"} than the supply allows.`;
  }
  if (
    /conflict|overlap|already occupied|two pieces|cannot share|same cell|cell.*occupied/i.test(
      message,
    )
  ) {
    return `Those pieces are in conflict${zoneName}.`;
  }
  if (/card.*(?:value|field)|(?:value|field).*card/i.test(message)) {
    return `That card face${faceName} has a value the cards do not have${attributeName}.`;
  }
  if (/duplicate.*name|name.*duplicate|already in use/i.test(message)) {
    return "That name is already in use.";
  }
  if (/unknown layout/i.test(message)) return "Unknown layout.";
  if (/no concrete zone instance|unknown (?:starting )?zone|zone.*not.*table/i.test(message)) {
    return `The zone${zoneName} is not on this table.`;
  }
  if (/component.*(?:unknown|no concrete|starting zone)|piece.*not.*table/i.test(message)) {
    return `A piece${pieceName} is not on this table.`;
  }
  if (
    /zone.*(?:too small|positive finite|width\/height)|polygon bounds.*positive|zone.*small/i.test(
      message,
    )
  ) {
    return `That zone${zoneName} is too small.`;
  }
  const numberPatterns = [
    /range|positive|non-negative|safe integer|finite/i,
    /outside.*(?:minimum|maximum)|must be.*(?:number|integer)/i,
    /width|height|size|quantity|cell row|cell column/i,
  ];
  if (numberPatterns.some((pattern) => pattern.test(message))) {
    return "That number is outside the allowed range.";
  }
  console.debug(message);
  return generalError;
}
