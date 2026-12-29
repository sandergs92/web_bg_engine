import type { Project } from "@web-bg/engine";

/** The smallest project from which the template edit functions can build. */
export function blankProject(name: string): Project {
  return {
    id: "template-project",
    name,
    description: "",
    table: { width: 600, height: 400, snapGrid: null },
    rulebook: { markdown: "", version: "1.0.0", sources: [] },
    componentDefinitions: [],
    zoneDefinitions: [],
    layouts: [
      {
        id: "table-layout",
        name: "Table layout",
        zones: [],
        components: [],
        setupScript: [],
      },
    ],
    attributes: [],
    derivedValues: [],
    coreActions: [],
    standingRules: [],
    phases: [],
    effectTemplates: [],
    vocabulary: [],
  };
}

export function rectangle(x: number, y: number, width: number, height: number) {
  return { kind: "rectangle" as const, x, y, width, height };
}
