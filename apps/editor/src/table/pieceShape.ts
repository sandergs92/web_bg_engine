import type { EntityId, GameState } from "@web-bg/engine";

export type RoundTokenShape = "disc" | "ring" | "crown";

/** Round token shapes whose outlines should follow a circle rather than a box. */
export function roundTokenShape(
  state: GameState,
  componentId: EntityId | null,
): RoundTokenShape | null {
  if (componentId === null) return null;
  const component = state.components.find((candidate) => candidate.id === componentId);
  if (component === undefined) return null;
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component.definitionId,
  );
  if (definition?.type !== "token") return null;
  // A token without an appearance is drawn as a disc.
  if (definition.appearance === undefined || definition.appearance === null) return "disc";
  if (definition.appearance.kind !== "token") return null;
  const shape = definition.appearance.shape;
  return shape === "disc" || shape === "ring" || shape === "crown" ? shape : null;
}
