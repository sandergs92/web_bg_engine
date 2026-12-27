import type { Size } from "@web-bg/engine";
import type { Insets } from "../camera.js";
import type { Scene } from "../types.js";

export function stageMetrics(scene: Scene, insets: Insets, size: Size, aboveTrayInset = 0) {
  const percentage =
    scene.fit.scale > 0 ? Math.round((scene.camera.scale / scene.fit.scale) * 100) : 100;
  const controlsBottom =
    scene.tray === null
      ? insets.bottom + 12
      : Math.max(insets.bottom + 12, size.height - scene.tray.y + aboveTrayInset + 12);
  return { percentage, controlsBottom };
}
