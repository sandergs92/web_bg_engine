import { setProjectField } from "../design/edits/project.js";
import { blankProject } from "./blank.js";

/** A bare table with one layout and no pieces or rules. */
export function emptyTable() {
  return setProjectField(blankProject("Empty table"), {
    description: "An empty table ready for a new game.",
    tableSize: { width: 600, height: 400 },
  });
}
