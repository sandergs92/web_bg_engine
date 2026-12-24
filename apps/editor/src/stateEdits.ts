import type { ComponentStateDefinition, EntityId, Project } from "@web-bg/engine";

export function nextStateId(
  componentId: EntityId,
  states: readonly ComponentStateDefinition[],
): string {
  const ids = new Set(states.map((state) => state.id));
  let n = 1;
  while (ids.has(`${componentId}-state-${n}`)) n += 1;
  return `${componentId}-state-${n}`;
}

function validateStates(states: ComponentStateDefinition[]): void {
  if (!Array.isArray(states)) throw new Error("Component states must be an array.");
  const ids = new Set<string>();
  for (const state of states) {
    if (
      state === null || typeof state !== "object" ||
      typeof state.id !== "string" || state.id.trim().length === 0 ||
      typeof state.name !== "string" || state.name.trim().length === 0
    ) {
      throw new Error("Each component state must have a nonempty string ID and name.");
    }
    if (ids.has(state.id)) throw new Error(`Duplicate component state ID "${state.id}".`);
    ids.add(state.id);
  }
}

/** Replace one definition's states without breaking layout instance references. */
export function updateComponentStates(
  project: Project,
  componentId: EntityId,
  states: ComponentStateDefinition[],
): Project {
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  if (matches.length !== 1) {
    throw new Error(`Component "${componentId}" must match exactly one definition.`);
  }
  validateStates(states);
  const stateIds = new Set(states.map((state) => state.id));
  for (const layout of project.layouts) {
    for (const instance of layout.components) {
      if (instance.definitionId !== componentId || instance.state === null) continue;
      if (!stateIds.has(instance.state)) {
        throw new Error(
          `Layout "${layout.id}" component "${instance.id}" references missing state "${instance.state}" for component "${componentId}".`,
        );
      }
    }
  }

  const next = JSON.parse(JSON.stringify(project)) as Project;
  const target = next.componentDefinitions.find((item) => item.id === componentId)!;
  target.states = JSON.parse(JSON.stringify(states)) as ComponentStateDefinition[];
  return next;
}
