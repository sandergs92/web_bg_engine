import type { EntityId, LayoutDefinition, Project, ZoneInstance } from "@web-bg/engine";

import { EditError } from "../edit.js";
import { requireOne } from "./common.js";
import { assertNoRuleUses } from "./layoutReferences.js";

export function layoutHasZone(layout: LayoutDefinition, zoneId: EntityId): boolean {
  return layout.zones.some((zone) => zone.id === zoneId || zone.definitionId === zoneId);
}

function layoutsWithZone(project: Project, zoneId: EntityId): LayoutDefinition[] {
  return project.layouts.filter((layout) => layoutHasZone(layout, zoneId));
}

function matchesZone(zone: ZoneInstance, ids: ReadonlySet<string>): boolean {
  return ids.has(zone.id) || ids.has(zone.definitionId);
}

interface RemovalPlan {
  zoneIds: Set<string>;
  zoneInstanceIds: Set<string>;
  components: LayoutDefinition["components"];
  label: string;
}

function removalPlan(project: Project, layoutId: EntityId, zoneId: EntityId): RemovalPlan {
  const layout = requireOne(project.layouts, layoutId, "table layout");
  const zoneIds = new Set<string>([zoneId]);
  const componentIds = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    const instanceIds = new Set(
      layout.zones.filter((zone) => matchesZone(zone, zoneIds)).map((zone) => zone.id),
    );
    for (const component of layout.components) {
      if (instanceIds.has(component.zoneId) && !componentIds.has(component.id)) {
        componentIds.add(component.id);
        changed = true;
      }
    }
    const componentKeys = new Set(componentIds);
    for (const component of layout.components) {
      if (componentIds.has(component.id)) componentKeys.add(component.definitionId);
    }
    for (const definition of project.zoneDefinitions) {
      if (
        definition.host.kind !== "table" &&
        componentKeys.has(definition.host.componentId) &&
        !zoneIds.has(definition.id)
      ) {
        zoneIds.add(definition.id);
        changed = true;
      }
    }
  }
  const zoneInstances = layout.zones.filter((zone) => matchesZone(zone, zoneIds));
  const zoneInstanceIds = new Set(zoneInstances.map((zone) => zone.id));
  const components = layout.components.filter((component) => zoneInstanceIds.has(component.zoneId));
  const parts: string[] = [];
  if (components.length > 0) {
    parts.push(`${components.length} ${components.length === 1 ? "piece" : "pieces"}`);
  }
  if (zoneIds.size > 1) parts.push(`${zoneIds.size} zones`);
  const label = `Not in this layout${parts.length === 0 ? "" : `, with ${parts.join(" and ")}`}`;
  return { zoneIds, zoneInstanceIds, components, label };
}

/** The menu text, or null when this is the last layout containing the zone. */
export function zoneMenuLabel(
  project: Project,
  layoutId: EntityId,
  zoneId: EntityId,
): string | null {
  if (project.layouts.length <= 1 || layoutsWithZone(project, zoneId).length <= 1) return null;
  return removalPlan(project, layoutId, zoneId).label;
}

/** Remove a zone and its starting pieces from only the open layout. */
export function removeZoneFromLayout(
  project: Project,
  layoutId: EntityId,
  zoneId: EntityId,
): Project {
  if (zoneMenuLabel(project, layoutId, zoneId) === null) {
    throw new EditError("This zone is needed in the last layout that has it.");
  }
  const plan = removalPlan(project, layoutId, zoneId);
  assertNoRuleUses(
    project,
    layoutId,
    new Set([...plan.zoneIds, ...plan.zoneInstanceIds]),
    new Set(plan.components.map((component) => component.id)),
  );
  const removedComponents = new Set(plan.components.map((component) => component.id));
  return {
    ...project,
    layouts: project.layouts.map((layout) => {
      if (layout.id !== layoutId) return layout;
      return {
        ...layout,
        zones: layout.zones
          .filter((zone) => !plan.zoneInstanceIds.has(zone.id))
          .map((zone) => ({
            ...zone,
            componentIds: zone.componentIds.filter((id) => !removedComponents.has(id)),
          })),
        components: layout.components
          .filter((component) => !removedComponents.has(component.id))
          .map((component) => ({
            ...component,
            childZoneIds: component.childZoneIds.filter((id) => !plan.zoneInstanceIds.has(id)),
          })),
      };
    }),
  };
}

function pieceName(project: Project, componentId: EntityId): string {
  const instance = project.layouts
    .flatMap((layout) => layout.components)
    .find((component) => component.id === componentId);
  const definitionId = instance?.definitionId ?? componentId;
  const definition = project.componentDefinitions.find((piece) => piece.id === definitionId);
  return definition?.name?.trim() || definition?.type || "piece";
}

/** Bring back an empty zone in project definition order, with its authored host. */
export function bringZoneBack(project: Project, layoutId: EntityId, zoneId: EntityId): Project {
  const zone = requireOne(project.zoneDefinitions, zoneId, "zone");
  const layout = requireOne(project.layouts, layoutId, "table layout");
  if (layoutHasZone(layout, zoneId)) return project;
  let hostComponent: LayoutDefinition["components"][number] | undefined;
  const host = zone.host;
  if (host.kind !== "table") {
    hostComponent = layout.components.find((component) => component.id === host.componentId);
    if (hostComponent === undefined) {
      throw new EditError(
        `The piece '${pieceName(project, host.componentId)}' is not in this layout.`,
      );
    }
  }
  const template: ZoneInstance = {
    id: zone.id,
    definitionId: zone.id,
    seatId: null,
    componentIds: [],
  };
  const order = new Map(project.zoneDefinitions.map((candidate, index) => [candidate.id, index]));
  const targetOrder = order.get(zone.id) ?? 0;
  const zones = [...layout.zones];
  let index = 0;
  for (let current = 0; current < zones.length; current += 1) {
    const currentOrder = order.get(zones[current]!.definitionId) ?? -1;
    if (currentOrder < targetOrder) index = current + 1;
  }
  zones.splice(index, 0, template);
  return {
    ...project,
    layouts: project.layouts.map((candidate) => {
      if (candidate.id !== layoutId) return candidate;
      return {
        ...candidate,
        zones,
        components: candidate.components.map((component) =>
          hostComponent !== undefined && component.id === hostComponent.id
            ? {
                ...component,
                childZoneIds: [...new Set([...component.childZoneIds, template.id])],
              }
            : component,
        ),
      };
    }),
  };
}
