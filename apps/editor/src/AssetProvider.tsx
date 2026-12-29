import type { ReactNode } from "react";
import type { Project } from "@web-bg/engine";

import { setAssetSource } from "./table/draw/images.js";

/** Publish the editor's pictures before canvas effects resolve asset references. */
export function AssetProvider({ project, children }: { project: Project; children: ReactNode }) {
  setAssetSource(project);
  return <>{children}</>;
}
