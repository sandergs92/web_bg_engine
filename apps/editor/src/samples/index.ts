import type { Project } from "@web-bg/engine";

import hexJson from "./hex.json" with { type: "json" };
import regicideJson from "./regicide.json" with { type: "json" };
import ticTacToeJson from "./tic-tac-toe.json" with { type: "json" };
import townJson from "./town.json" with { type: "json" };
import yachtJson from "./yacht.json" with { type: "json" };

export interface ProjectSample {
  id: string;
  name: string;
  load(): Project;
}

function jsonSample(project: Project): ProjectSample {
  return {
    id: project.id,
    name: project.name,
    load: () => structuredClone(project),
  };
}

export const samples: ProjectSample[] = [
  jsonSample(ticTacToeJson as Project),
  jsonSample(regicideJson as Project),
  jsonSample(yachtJson as Project),
  jsonSample(hexJson as Project),
  jsonSample(townJson as Project),
];
