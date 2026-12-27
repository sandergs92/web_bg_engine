import { useEffect, useState } from "react";
import type { EntityId, GameState } from "@web-bg/engine";
import type { Box, TableLayout } from "../layout.js";
import type { Scene } from "../types.js";
import { sceneTooltipText } from "./tooltipText.js";
import type { StageNames } from "./tooltipText.js";
import { TOOLTIP_DELAY, itemIsVisible, pieceMatches } from "./utils.js";

interface StageTooltipOptions {
  state: GameState;
  layout: TableLayout;
  scene: Scene;
  hiddenZones: ReadonlySet<EntityId>;
  names: StageNames;
  hovered: string | null;
  focused: string | null;
  selected: string | null;
}

/** Delay the tooltip and keep its text and preview anchored to the final scene. */
export function useStageTooltip({
  state,
  layout,
  scene,
  hiddenZones,
  names,
  hovered,
  focused,
  selected,
}: StageTooltipOptions) {
  const [tooltipId, setTooltipId] = useState<string | null>(null);
  const activeTooltipId = hovered ?? focused;
  useEffect(() => {
    setTooltipId(null);
    if (activeTooltipId === null) return;
    const timer = window.setTimeout(() => setTooltipId(activeTooltipId), TOOLTIP_DELAY);
    return () => window.clearTimeout(timer);
  }, [activeTooltipId]);
  const item = scene.items.find(
    (candidate) => candidate.id === tooltipId && itemIsVisible(candidate),
  );
  const text =
    item === undefined ? null : sceneTooltipText(state, layout, hiddenZones, item, names, scene);
  const box: Box | null = item !== undefined && "box" in item ? item.box : null;
  const lift =
    item?.kind === "piece"
      ? pieceMatches(selected, item)
        ? 10
        : pieceMatches(hovered, item)
          ? 4
          : 0
      : 0;
  return { item, text, box, lift };
}
