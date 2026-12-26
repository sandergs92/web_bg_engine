import type { Project } from "@web-bg/engine";

import { createDefaultProject } from "../project.js";
import regicideJson from "./regicide.json" with { type: "json" };
import ticTacToeJson from "./tic-tac-toe.json" with { type: "json" };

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

const defaultProject = createDefaultProject();

export const samples: ProjectSample[] = [
  {
    id: defaultProject.id,
    name: defaultProject.name,
    load: createDefaultProject,
  },
  jsonSample(ticTacToeJson as Project),
  jsonSample(regicideJson as Project),
];
