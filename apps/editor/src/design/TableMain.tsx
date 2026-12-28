import { DesignStage } from "./table/DesignStage.js";

/** The Design table uses the same layout, scene and drawing as Play. */
export function TableMain() {
  return (
    <div className="design-canvas" aria-label="Design canvas">
      <DesignStage />
    </div>
  );
}
