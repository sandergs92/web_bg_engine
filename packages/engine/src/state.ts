import { assertValidAttributeValue } from "./attributes.js";
import { isMissingCell } from "./cells.js";
import { createGenerator } from "./random.js";
import { validateVisualDefinitions } from "./visual.js";
import { validatePresentation, withoutAssets } from "./presentation.js";
import { valuesRulesNotice } from "./rule-values.js";
import { validateRuleDefinitions } from "./rules-schema.js";
import { possibleStates } from "./states.js";
import { markProjectDefinitionsStable } from "./project-definitions.js";
import { guardResult } from "./immutability.js";
import { runSetup, usesRuleRuntime } from "./transaction.js";
import type {
  ApplyResult,
  Attribute,
  CellAddress,
  ComponentDefinition,
  ComponentInstance,
  EntityId,
  GameEvent,
  GameState,
  LayoutDefinition,
  Project,
  Seat,
  SeatId,
  ZoneAdjacency,
  ZoneDefinition,
  ZoneInstance,
} from "./types.js";

// Only snapshots made here are reusable; seat signatures retain seat-dependent checks.
const initializedProjects = new WeakSet<Project>();
const initializedProjectSeatSignatures = new WeakMap<Project, string>();

/** Clone through JSON so no input object can be retained by the returned state. */
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function findById<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
): T | undefined {
  return items.find((item) => item.id === id);
}

function assertUniqueIds(ids: readonly string[], label: string): void {
  const seen: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0) {
      throw new Error(`${label} IDs must be non-empty strings.`);
    }
    if (seen.includes(id)) {
      throw new Error(`Duplicate ${label} ID "${id}".`);
    }
    seen.push(id);
  }
}

function assertSeatReference(
  seatId: SeatId | null,
  seats: readonly Seat[],
  label: string,
): void {
  if (seatId !== null && !seats.some((seat) => seat.id === seatId)) {
    throw new Error(`${label} references unknown seat "${seatId}".`);
  }
}

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer.`);
  }
}

function validateCell(
  component: ComponentInstance,
  zoneDefinition: ZoneDefinition,
): void {
  if (zoneDefinition.type !== "grid") {
    if (component.cell !== null) {
      throw new Error(
        `Component "${component.id}" has a cell address in non-grid zone definition "${zoneDefinition.id}".`,
      );
    }
    return;
  }

  if (zoneDefinition.shape.kind !== "rectangle") {
    throw new Error(`Grid zone definition "${zoneDefinition.id}" must have a rectangular shape.`);
  }
  const cell: CellAddress | null = component.cell;
  if (cell === null) {
    throw new RangeError(
      `Component "${component.id}" in grid zone definition "${zoneDefinition.id}" must have a cell address.`,
    );
  }
  assertNonNegativeInteger(cell.row, `Component "${component.id}" cell row`);
  assertNonNegativeInteger(
    cell.column,
    `Component "${component.id}" cell column`,
  );
  const grid = zoneDefinition.grid;
  if (grid !== undefined &&
    (cell.row >= grid.rows || cell.column >= grid.columns)) {
    throw new RangeError(
      `Component "${component.id}" cell ${cell.row},${cell.column} is outside grid "${zoneDefinition.id}".`,
    );
  }
  if (grid !== undefined && isMissingCell(zoneDefinition, cell)) {
    throw new RangeError(
      `Component "${component.id}" cell ${cell.row},${cell.column} is missing ` +
        `from grid "${zoneDefinition.id}".`,
    );
  }
}

function validateQuantityLimits(
  project: Project,
  layout: LayoutDefinition,
): void {
  for (const definition of project.componentDefinitions) {
    if (
      definition.quantity !== null &&
      (!Number.isSafeInteger(definition.quantity) || definition.quantity < 0)
    ) {
      throw new RangeError(
        `Component definition "${definition.id}" quantity must be a non-negative safe integer or null.`,
      );
    }
    const count = layout.components.filter(
      (component) => component.definitionId === definition.id,
    ).length;
    if (definition.quantity !== null && count > definition.quantity) {
      throw new RangeError(
        `Component definition "${definition.id}" quantity ${definition.quantity} is exceeded by ${count} layout instances.`,
      );
    }
  }
}

function validateStartingPlacements(layout: LayoutDefinition): void {
  for (const component of layout.components) {
    if (!findById(layout.zones, component.zoneId)) {
      throw new Error(
        `Component "${component.id}" references unknown starting zone "${component.zoneId}".`,
      );
    }
    const memberships = layout.zones.filter((zone) =>
      zone.componentIds.includes(component.id),
    );
    if (memberships.length !== 1) {
      throw new Error(
        `Component "${component.id}" must occur in exactly one starting zone; found ${memberships.length}.`,
      );
    }
    const membership = memberships[0];
    if (membership === undefined || membership.id !== component.zoneId) {
      throw new Error(
        `Component "${component.id}" zoneId "${component.zoneId}" is inconsistent with its starting zone membership.`,
      );
    }
  }

  for (const zone of layout.zones) {
    for (const componentId of zone.componentIds) {
      const component = findById(layout.components, componentId);
      if (component === undefined) {
        throw new Error(
          `Zone "${zone.id}" references unknown component "${componentId}".`,
        );
      }
      if (component.zoneId !== zone.id) {
        throw new Error(
          `Zone "${zone.id}" and component "${componentId}" disagree about the starting zone.`,
        );
      }
    }
  }
}

function validateHostsAndChildren(
  project: Project,
  layout: LayoutDefinition,
): void {
  for (const zone of layout.zones) {
    const definition = findById(project.zoneDefinitions, zone.definitionId);
    if (definition === undefined) {
      // The definition reference is checked before this helper is called.
      throw new Error(`Zone "${zone.id}" has an unknown definition.`);
    }
    if (definition.host.kind === "table") {
      continue;
    }
    const host = findById(layout.components, definition.host.componentId);
    if (host === undefined) {
      throw new Error(
        `Zone "${zone.id}" host references unknown component "${definition.host.componentId}".`,
      );
    }
    if (definition.host.kind === "board") {
      const hostDefinition = findById(
        project.componentDefinitions,
        host.definitionId,
      );
      if (hostDefinition?.type !== "board") {
        throw new Error(
          `Board zone "${zone.id}" must be hosted by a board component.`,
        );
      }
    }
    if (!host.childZoneIds.includes(zone.id)) {
      throw new Error(
        `Host component "${host.id}" does not list child zone "${zone.id}".`,
      );
    }
  }

  for (const component of layout.components) {
    for (const childZoneId of component.childZoneIds) {
      const childZone = findById(layout.zones, childZoneId);
      if (childZone === undefined) {
        throw new Error(
          `Component "${component.id}" references unknown child zone "${childZoneId}".`,
        );
      }
      const definition = findById(project.zoneDefinitions, childZone.definitionId);
      if (
        definition === undefined ||
        definition.host.kind === "table" ||
        definition.host.componentId !== component.id
      ) {
        throw new Error(
          `Child zone "${childZoneId}" is not hosted by component "${component.id}".`,
        );
      }
    }
  }
}

function validateAdjacencyKind(project: Project, adjacency: ZoneAdjacency): void {
  if (adjacency.kind === "zone") {
    if (adjacency.derivedValueId !== null) throw new Error(`Zone adjacency "${adjacency.id}" must have a null derivedValueId.`);
  } else if (adjacency.kind === "derived") {
    if (adjacency.derivedValueId === null) throw new Error(`Derived adjacency "${adjacency.id}" requires a derived value ID.`);
    if (!project.derivedValues.some((derived) => derived.id === adjacency.derivedValueId)) throw new Error(`Derived adjacency "${adjacency.id}" references an unknown derived value.`);
  } else {
    throw new Error(`Adjacency "${adjacency.id}" has unknown adjacency kind.`);
  }
}

function validateAdjacency(
  project: Project,
  layout: LayoutDefinition,
): void {
  for (const definition of project.zoneDefinitions) {
    for (const adjacency of definition.adjacency) {
      validateAdjacencyKind(project, adjacency);
    }
  }
  const definitionIds = project.zoneDefinitions.map((definition) => definition.id);
  const layoutZoneIds = layout.zones.map((zone) => zone.id);
  const allLayoutZoneIds = new Set(
    project.layouts.flatMap((candidate) => candidate.zones.map((zone) => zone.id)),
  );

  for (const definition of project.zoneDefinitions) {
    assertUniqueIds(
      definition.adjacency.map((adjacency) => adjacency.id),
      `adjacency for zone definition "${definition.id}"`,
    );
    for (const adjacency of definition.adjacency) {
      const sourceIsDefinition = adjacency.zoneId === definition.id;
      const sourceIsInstance =
        layout.zones.some(
          (candidate) =>
            candidate.id === adjacency.zoneId &&
            candidate.definitionId === definition.id,
        ) ||
        project.layouts.some((candidateLayout) =>
          candidateLayout.zones.some(
            (candidate) =>
              candidate.id === adjacency.zoneId && candidate.definitionId === definition.id,
          ),
        );
      if (!sourceIsDefinition && !sourceIsInstance) {
        throw new Error(
          `Adjacency "${adjacency.id}" has unknown source zone "${adjacency.zoneId}".`,
        );
      }
      if (
        !definitionIds.includes(adjacency.targetZoneId) &&
        !layoutZoneIds.includes(adjacency.targetZoneId) &&
        !allLayoutZoneIds.has(adjacency.targetZoneId)
      ) {
        throw new Error(
          `Adjacency "${adjacency.id}" references unknown target zone "${adjacency.targetZoneId}".`,
        );
      }
    }
  }
}

interface ZoneExpansion {
  template: ZoneInstance;
  definition: ZoneDefinition;
  copies: ZoneInstance[];
}

function expandZones(
  layout: LayoutDefinition,
  seats: readonly Seat[],
  project: Project,
): ZoneExpansion[] {
  return layout.zones.map((template) => {
    const definition = findById(project.zoneDefinitions, template.definitionId);
    if (definition === undefined) {
      throw new Error(
        `Zone "${template.id}" references unknown zone definition "${template.definitionId}".`,
      );
    }
    if (definition.perSeat) {
      if (template.seatId !== null) {
        throw new Error(
          `Per-seat zone template "${template.id}" must have a null seatId.`,
        );
      }
      return {
        template,
        definition,
        copies: seats.map((seat) => {
          const copy = cloneJson(template);
          copy.id = `${template.id}::${seat.id}`;
          copy.seatId = seat.id;
          copy.componentIds = [];
          return copy;
        }),
      };
    }

    if (template.seatId !== null) {
      throw new Error(`Shared zone "${template.id}" must have a null seatId.`);
    }
    const copy = cloneJson(template);
    copy.componentIds = [];
    return { template, definition, copies: [copy] };
  });
}

function resolveStartingZone(
  component: ComponentInstance,
  expansion: ZoneExpansion,
): EntityId {
  if (!expansion.definition.perSeat) {
    return expansion.template.id;
  }
  if (component.owner === null) {
    throw new Error(
      `Component "${component.id}" starts in per-seat zone "${expansion.template.id}" without an owner; the seat copy is ambiguous.`,
    );
  }
  const copy = expansion.copies.find(
    (candidate) => candidate.seatId === component.owner,
  );
  if (copy === undefined) {
    throw new Error(
      `Component "${component.id}" owner "${component.owner}" has no copy of per-seat zone "${expansion.template.id}".`,
    );
  }
  return copy.id;
}

function instantiateZonesAndComponents(
  layout: LayoutDefinition,
  seats: readonly Seat[],
  project: Project,
): { zones: ZoneInstance[]; components: ComponentInstance[] } {
  const expansions = expandZones(layout, seats, project);
  const allZoneIds = expansions.flatMap((expansion) =>
    expansion.copies.map((copy) => copy.id),
  );
  assertUniqueIds(allZoneIds, "concrete zone");

  const resolvedZoneIds = layout.components.map((component) => {
    const expansion = expansions.find(
      (candidate) => candidate.template.id === component.zoneId,
    );
    if (expansion === undefined) {
      throw new Error(
        `Component "${component.id}" references unknown starting zone "${component.zoneId}".`,
      );
    }
    return resolveStartingZone(component, expansion);
  });

  const zones = expansions.flatMap((expansion) =>
    expansion.copies.map((copy) => {
      for (const componentId of expansion.template.componentIds) {
        const componentIndex = layout.components.findIndex(
          (component) => component.id === componentId,
        );
        const component = layout.components[componentIndex];
        if (component === undefined) {
          throw new Error(
            `Zone "${expansion.template.id}" references unknown component "${componentId}".`,
          );
        }
        if (resolvedZoneIds[componentIndex] === copy.id) {
          copy.componentIds.push(componentId);
        }
      }
      return copy;
    }),
  );

  const components = layout.components.map((component, index) => {
    const instantiated = cloneJson(component);
    const resolvedZoneId = resolvedZoneIds[index];
    if (resolvedZoneId === undefined) {
      throw new Error(`Component "${component.id}" has no resolved starting zone.`);
    }
    instantiated.zoneId = resolvedZoneId;
    instantiated.childZoneIds = component.childZoneIds.flatMap((childZoneId) => {
      const expansion = expansions.find(
        (candidate) => candidate.template.id === childZoneId,
      );
      if (expansion === undefined) {
        throw new Error(
          `Component "${component.id}" references unknown child zone "${childZoneId}".`,
        );
      }
      return expansion.copies.map((copy) => copy.id);
    });
    return instantiated;
  });

  return { zones, components };
}

function validateAttributeInputs(
  project: Project,
  layoutId: EntityId,
  seats: readonly Seat[],
  projectValidated = false,
): void {
  if (!projectValidated) {
    assertUniqueIds(
      project.attributes.map((definition) => definition.id),
      "game attribute definition",
    );
    for (const definition of project.attributes) {
      assertValidAttributeValue(
        definition.defaultValue,
        definition.type,
        `Game attribute definition "${definition.id}" default value`,
        definition.optional === true,
      );
    }

    for (const componentDefinition of project.componentDefinitions) {
      assertUniqueIds(
        componentDefinition.attributes.map((definition) => definition.id),
        `attribute definitions for component "${componentDefinition.id}"`,
      );
      for (const definition of componentDefinition.attributes) {
        assertValidAttributeValue(
          definition.defaultValue,
          definition.type,
          `Component attribute definition "${definition.id}" default value`,
          definition.optional === true,
        );
      }
    }
  }

  const layout = findById(project.layouts, layoutId);
  if (layout !== undefined) {
    for (const component of layout.components) {
      const componentDefinition = findById(
        project.componentDefinitions,
        component.definitionId,
      );
      if (componentDefinition === undefined) {
        continue;
      }
      assertUniqueIds(
        component.attributes.map((attribute) => attribute.definitionId),
        `attribute instance definition IDs for component "${component.id}"`,
      );
      for (const override of component.attributes) {
        const definition = componentDefinition.attributes.find(
          (candidate) => candidate.id === override.definitionId,
        );
        if (definition === undefined) {
          throw new Error(
            `Component "${component.id}" has unknown attribute override "${override.definitionId}".`,
          );
        }
        if (override.type !== definition.type) {
          throw new Error(
            `Component "${component.id}" attribute override "${override.definitionId}" has the wrong type.`,
          );
        }
        assertValidAttributeValue(
          override.value,
          definition.type,
          `Component "${component.id}" attribute override "${override.definitionId}" value`,
          definition.optional === true,
        );
      }
    }
  }

  for (const seat of seats) {
    assertUniqueIds(
      seat.attributes.map((attribute) => attribute.id),
      `attribute instance IDs for seat "${seat.id}"`,
    );
    assertUniqueIds(
      seat.attributes.map((attribute) => attribute.definitionId),
      `attribute instance definition IDs for seat "${seat.id}"`,
    );
    for (const attribute of seat.attributes) {
      const definition = project.seatAttributes?.find(
        (candidate) => candidate.id === attribute.definitionId,
      );
      assertValidAttributeValue(
        attribute.value,
        attribute.type,
        `Seat "${seat.id}" attribute "${attribute.id}" value`,
        definition?.optional === true,
      );
    }
  }
}

function addSeatAttributeDefaults(project: Project, seats: Seat[]): void {
  const definitions = project.seatAttributes ?? [];
  for (const definition of definitions) {
    assertValidAttributeValue(
      definition.defaultValue,
      definition.type,
      `Seat attribute definition "${definition.id}" default value`,
      definition.optional === true,
    );
  }

  for (const seat of seats) {
    for (const attribute of seat.attributes) {
      const definition = definitions.find(
        (candidate) => candidate.id === attribute.definitionId,
      );
      if (definition === undefined) continue;
      if (attribute.type !== definition.type) {
        throw new Error(
          `Seat "${seat.id}" attribute "${attribute.definitionId}" has the wrong type.`,
        );
      }
      assertValidAttributeValue(
        attribute.value,
        definition.type,
        `Seat "${seat.id}" attribute "${attribute.definitionId}" value`,
        definition.optional === true,
      );
    }
    for (const definition of definitions) {
      if (seat.attributes.some((attribute) => attribute.definitionId === definition.id)) {
        continue;
      }
      seat.attributes.push({
        id: definition.id,
        definitionId: definition.id,
        name: definition.name,
        type: definition.type,
        value: cloneJson(definition.defaultValue),
      });
    }
    assertUniqueIds(
      seat.attributes.map((attribute) => attribute.id),
      `attribute instance IDs for seat "${seat.id}"`,
    );
    assertUniqueIds(
      seat.attributes.map((attribute) => attribute.definitionId),
      `attribute instance definition IDs for seat "${seat.id}"`,
    );
  }
}

function instantiateComponentAttributes(
  component: ComponentInstance,
  definition: ComponentDefinition,
): Attribute[] {
  const attributes = definition.attributes.map((attributeDefinition) => {
    const override = component.attributes.find(
      (attribute) => attribute.definitionId === attributeDefinition.id,
    );
    return {
      id: attributeDefinition.id,
      definitionId: attributeDefinition.id,
      name: attributeDefinition.name,
      type: attributeDefinition.type,
      value: cloneJson(
        override === undefined
          ? attributeDefinition.defaultValue
          : override.value,
      ),
    };
  });
  assertUniqueIds(
    attributes.map((attribute) => attribute.id),
    `attribute instance IDs for component "${component.id}"`,
  );
  assertUniqueIds(
    attributes.map((attribute) => attribute.definitionId),
    `attribute instance definition IDs for component "${component.id}"`,
  );
  return attributes;
}

function validateConcreteReferences(
  zones: readonly ZoneInstance[],
  components: readonly ComponentInstance[],
): void {
  for (const component of components) {
    const memberships = zones.filter((zone) =>
      zone.componentIds.includes(component.id),
    );
    if (
      memberships.length !== 1 ||
      memberships[0]?.id !== component.zoneId
    ) {
      throw new Error(
        `Component "${component.id}" does not have exactly one consistent concrete starting zone.`,
      );
    }
    for (const childZoneId of component.childZoneIds) {
      if (!findById(zones, childZoneId)) {
        throw new Error(
          `Component "${component.id}" references unknown concrete child zone "${childZoneId}".`,
        );
      }
    }
  }
  for (const zone of zones) {
    assertUniqueIds(zone.componentIds, `component IDs in zone "${zone.id}"`);
    for (const componentId of zone.componentIds) {
      const component = findById(components, componentId);
      if (component === undefined || component.zoneId !== zone.id) {
        throw new Error(
          `Concrete zone "${zone.id}" has inconsistent component "${componentId}".`,
        );
      }
    }
  }
}

export interface InitializeOptions {
  /** False gives the starting position as the layout holds it, before setup runs. */
  setup?: boolean;
}

/**
 * Instantiate a layout and run its setup. The returned project is a deep
 * snapshot; all runtime zone and component records are new JSON data.
 */
export function initializeGame(
  project: Project,
  layoutId: EntityId,
  seats: Seat[],
  seed: number,
  options: InitializeOptions = {},
): ApplyResult {
  const reuseProject = initializedProjects.has(project);
  if (!reuseProject) {
    validateVisualDefinitions(project);
    validatePresentation(project, true);
  }
  // Before copying: a JSON copy would silently repair invalid seat values.
  validateAttributeInputs(project, layoutId, seats, reuseProject);
  const projectSnapshot = reuseProject ? withoutAssets(project) : cloneJson(withoutAssets(project));
  const gameProject = withoutAssets(projectSnapshot);
  const seatSnapshot = cloneJson(seats);

  if (!reuseProject) {
    assertUniqueIds(
      projectSnapshot.layouts.map((layout) => layout.id),
      "layout",
    );
  }
  const layout = findById(projectSnapshot.layouts, layoutId);
  if (layout === undefined) {
    throw new Error(`Unknown layout "${layoutId}".`);
  }

  if (!reuseProject) {
    assertUniqueIds(
      projectSnapshot.componentDefinitions.map((definition) => definition.id),
      "component definition",
    );
    assertUniqueIds(
      projectSnapshot.zoneDefinitions.map((definition) => definition.id),
      "zone definition",
    );
  }
  assertUniqueIds(
    seatSnapshot.map((seat) => seat.id),
    "seat",
  );
  assertUniqueIds(
    layout.zones.map((zone) => zone.id),
    "layout zone",
  );
  assertUniqueIds(
    layout.components.map((component) => component.id),
    "component",
  );

  const seatSignature = JSON.stringify(seatSnapshot);
  // New seats can change rule references even when the project is already valid.
  if (!reuseProject || initializedProjectSeatSignatures.get(projectSnapshot) !== seatSignature) {
    validateRuleDefinitions(projectSnapshot, seatSnapshot);
  }
  const seatRange = projectSnapshot.seatRange;
  if (
    seatRange !== undefined &&
    (seatSnapshot.length < seatRange.minimum || seatSnapshot.length > seatRange.maximum)
  ) {
    throw new Error(
      `Seat count ${seatSnapshot.length} is outside seatRange minimum ${seatRange.minimum} and maximum ${seatRange.maximum}.`,
    );
  }
  addSeatAttributeDefaults(projectSnapshot, seatSnapshot);
  validateQuantityLimits(projectSnapshot, layout);

  for (const component of layout.components) {
    const definition = findById(
      projectSnapshot.componentDefinitions,
      component.definitionId,
    );
    if (definition === undefined) {
      throw new Error(
        `Component "${component.id}" references unknown component definition "${component.definitionId}".`,
      );
    }
    if (component.state !== null) {
      const valid = possibleStates(definition).some(
        (state) => state.id === component.state,
      );
      if (!valid) {
        throw new Error(
          `Component "${component.id}" references unknown state "${component.state}" in definition "${definition.id}".`,
        );
      }
    }
    assertSeatReference(
      component.owner,
      seatSnapshot,
      `Component "${component.id}" owner`,
    );
    assertNonNegativeInteger(
      component.position,
      `Component "${component.id}" position`,
    );
    assertUniqueIds(
      component.childZoneIds,
      `child zones for component "${component.id}"`,
    );
  }

  for (const zone of layout.zones) {
    const definition = findById(
      projectSnapshot.zoneDefinitions,
      zone.definitionId,
    );
    if (definition === undefined) {
      throw new Error(
        `Zone "${zone.id}" references unknown zone definition "${zone.definitionId}".`,
      );
    }
    assertSeatReference(
      definition.owner,
      seatSnapshot,
      `Zone definition "${definition.id}" owner`,
    );
    assertUniqueIds(
      zone.componentIds,
      `component IDs in zone "${zone.id}"`,
    );
    for (const componentId of zone.componentIds) {
      if (!findById(layout.components, componentId)) {
        throw new Error(
          `Zone "${zone.id}" references unknown component "${componentId}".`,
        );
      }
    }
  }

  validateStartingPlacements(layout);
  validateHostsAndChildren(projectSnapshot, layout);
  validateAdjacency(projectSnapshot, layout);

  for (const component of layout.components) {
    const zone = findById(layout.zones, component.zoneId);
    const definition = zone
      ? findById(projectSnapshot.zoneDefinitions, zone.definitionId)
      : undefined;
    if (definition !== undefined) {
      validateCell(component, definition);
    }
  }

  const { zones, components } = instantiateZonesAndComponents(
    layout,
    seatSnapshot,
    projectSnapshot,
  );
  for (const component of components) {
    const definition = findById(
      projectSnapshot.componentDefinitions,
      component.definitionId,
    );
    if (definition === undefined) {
      throw new Error(`Component "${component.id}" has an unknown definition.`);
    }
    component.attributes = instantiateComponentAttributes(component, definition);
  }
  validateConcreteReferences(zones, components);

  const gameAttributes = projectSnapshot.attributes.map((definition) => ({
    id: definition.id,
    definitionId: definition.id,
    name: definition.name,
    type: definition.type,
    value: cloneJson(definition.defaultValue),
  }));
  const runSetupAtInitialization =
    options.setup !== false &&
    (usesRuleRuntime(projectSnapshot) || (layout.setupScript?.length ?? 0) > 0);
  const generator = createGenerator(seed);
  const event: GameEvent = {
    sequence: 1,
    actor: null,
    type: "game.initialized",
    cause: {
      moveId: null,
      clauseId: null,
      effectId: null,
      parentSequence: null,
    },
    payload: { layoutId, seed: generator.seed },
    visibility: "public",
    viewers: [],
  };
  const state: GameState = {
    project: gameProject,
    layoutId,
    seats: seatSnapshot,
    phasePointer: runSetupAtInitialization
      ? null
      : projectSnapshot.phases.find((phase) => phase.parentId === null)?.id ?? null,
    zones,
    components,
    attributes: gameAttributes,
    modifiers: [],
    pendingDecision: null,
    openWindows: [],
    generator,
    sequence: { nextEventSequence: 2, nextMoveSequence: 1 },
    turn: 1,
    turnEvents: [event],
    status: "playing",
    scores: {},
    ranking: [],
    endReason: null,
  };

  let result: ApplyResult;
  if (runSetupAtInitialization) {
    const setup = runSetup(state, layoutId);
    result = { state: setup.state, events: [event, ...setup.events] };
  } else {
    result = { state, events: [event] };
  }
  // Once per game, so that the first step of a playout does not pay for it.
  if (usesRuleRuntime(projectSnapshot)) valuesRulesNotice(projectSnapshot);
  initializedProjects.add(projectSnapshot);
  initializedProjects.add(gameProject);
  markProjectDefinitionsStable(projectSnapshot);
  markProjectDefinitionsStable(gameProject);
  initializedProjectSeatSignatures.set(projectSnapshot, seatSignature);
  initializedProjectSeatSignatures.set(gameProject, seatSignature);
  return guardResult(result);
}
