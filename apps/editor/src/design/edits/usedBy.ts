import type {
  AttributeDefinition,
  CardFaceLayoutDefinition,
  ComponentDefinition,
  ComponentType,
  DerivedValueDefinition,
  EntityId,
  Project,
  ZoneDefinition,
} from "@web-bg/engine";

export type UsedKind = "zone" | "piece" | "attribute" | "derived" | "cardFace";
export type UsedThing =
  | { kind: "zone"; id: EntityId }
  | { kind: "piece"; id: EntityId }
  | { kind: "attribute"; id: EntityId; pieceType?: ComponentType }
  | { kind: "derived"; id: EntityId }
  | { kind: "cardFace"; id: EntityId }
  | ZoneDefinition
  | ComponentDefinition
  | AttributeDefinition
  | DerivedValueDefinition
  | CardFaceLayoutDefinition;

function isReference(thing: UsedThing): thing is Extract<UsedThing, { kind: UsedKind }> {
  return (
    "kind" in thing &&
    (thing.kind === "zone" ||
      thing.kind === "piece" ||
      thing.kind === "attribute" ||
      thing.kind === "derived" ||
      thing.kind === "cardFace")
  );
}

function normalizeThing(thing: UsedThing): Extract<UsedThing, { kind: UsedKind }> {
  if (isReference(thing)) return thing;
  if ("regions" in thing) return { kind: "cardFace", id: thing.id };
  if ("formula" in thing) return { kind: "derived", id: thing.id };
  if ("shape" in thing) return { kind: "zone", id: thing.id };
  if ("size" in thing) return { kind: "piece", id: thing.id };
  return { kind: "attribute", id: thing.id };
}

function displayPieceName(piece: { name?: string; type: string }): string {
  return piece.name?.trim() || "Unnamed piece";
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const referenceKeys: Record<UsedKind, ReadonlySet<string>> = {
  zone: new Set([
    "zoneId",
    "toZoneId",
    "fromZoneId",
    "sourceZoneId",
    "targetZoneId",
    "zoneDefinitionId",
    "childZoneIds",
  ]),
  piece: new Set(["componentId", "componentDefinitionId", "pieceId"]),
  attribute: new Set(["attributeId", "fieldAttributeId", "colorBy"]),
  derived: new Set(["valueId", "previewId", "derivedValueId"]),
  cardFace: new Set(["layoutId", "cardLayoutId", "faceLayoutId"]),
};

/** definitionId is interpreted using the record that owns it. */
function isReferenceKey(kind: UsedKind, key: string, owner: Record<string, unknown>): boolean {
  if (key !== "definitionId") return referenceKeys[kind].has(key);
  if (kind === "zone") return Array.isArray(owner.componentIds);
  if (kind === "piece") {
    return typeof owner.zoneId === "string" && !Array.isArray(owner.componentIds);
  }
  if (kind === "attribute") return Object.hasOwn(owner, "value");
  return false;
}

export type ReferenceParameters = Record<string, unknown>;

/** Find references in expressions and records without confusing entity kinds. */
export function references(
  value: unknown,
  kind: UsedKind,
  id: string,
  reference = false,
  parameters?: ReferenceParameters,
): boolean {
  if (reference) {
    if (value === id) return true;
    if (Array.isArray(value)) {
      return value.some((item) => references(item, kind, id, true, parameters));
    }
    const expression = record(value);
    if (expression?.kind === "literal" && expression.value === id) return true;
    if (expression?.kind === "parameter" && typeof expression.name === "string") {
      const parameter = parameters?.[expression.name];
      if (
        parameter !== undefined &&
        references(parameter, kind, id, true, parameters)
      ) {
        return true;
      }
    }
  }
  if (Array.isArray(value)) {
    return value.some((item) => references(item, kind, id, false, parameters));
  }
  const owner = record(value);
  if (owner === null) return false;
  const ownParameters = record(owner.parameters);
  const nextParameters =
    parameters === undefined
      ? (ownParameters ?? undefined)
      : { ...(ownParameters ?? {}), ...parameters };
  return Object.entries(owner).some(([key, child]) =>
    references(
      child,
      kind,
      id,
      isReferenceKey(kind, key, owner),
      nextParameters,
    ),
  );
}

function addNamedUses(
  records: readonly { id: string; name?: string }[],
  kind: UsedKind,
  id: string,
  add: (name: string | undefined) => void,
): void {
  for (const record of records) {
    if (references(record, kind, id)) add(record.name);
  }
}

function addRuleUses(
  project: Project,
  kind: UsedKind,
  id: string,
  add: (name?: string) => void,
): void {
  addNamedUses(project.derivedValues, kind, id, add);
  addNamedUses(project.coreActions, kind, id, add);
  addNamedUses(project.standingRules, kind, id, add);
  addNamedUses(project.phases, kind, id, add);
  addNamedUses(project.effectTemplates, kind, id, add);
}

function addLayoutUses(
  project: Project,
  thing: Extract<UsedThing, { kind: UsedKind }>,
  add: (name: string | undefined) => void,
): void {
  const kind = thing.kind;
  const pieceIds =
    thing.kind === "attribute" && thing.pieceType !== undefined
      ? new Set(
          project.componentDefinitions
            .filter((piece) => piece.type === thing.pieceType)
            .map((piece) => piece.id),
        )
      : null;
  for (const layout of project.layouts) {
    const zoneIds = new Set(
      layout.zones
        .filter((zone) => zone.id === thing.id || zone.definitionId === thing.id)
        .map((zone) => zone.id),
    );
    const startsInZone =
      kind === "zone" && layout.components.some((piece) => zoneIds.has(piece.zoneId));
    const startsPiece =
      kind === "piece" && layout.components.some((piece) => piece.definitionId === thing.id);
    const ownAttributeValue =
      kind === "attribute" &&
      layout.components.some(
        (piece) =>
          (pieceIds === null || pieceIds.has(piece.definitionId)) &&
          piece.attributes.some((attribute) => attribute.definitionId === thing.id),
      );
    const childZone =
      kind === "zone" &&
      layout.components.some((piece) => piece.childZoneIds.some((id) => zoneIds.has(id)));
    if (
      startsInZone ||
      startsPiece ||
      ownAttributeValue ||
      childZone ||
      references(layout.setupScript, kind, thing.id)
    ) {
      add(layout.name);
    }
  }
}

/** List only human-readable records that really use a thing. */
export function usedBy(project: Project, thing: UsedThing): string[];
export function usedBy(project: Project, kind: UsedKind, id: EntityId): string[];
export function usedBy(
  project: Project,
  thingOrKind: UsedThing | UsedKind,
  id?: EntityId,
): string[] {
  const thing =
    typeof thingOrKind === "string"
      ? normalizeThing({ kind: thingOrKind, id: id ?? "" })
      : normalizeThing(thingOrKind);
  const names = new Set<string>();
  const add = (name: string | undefined): void => {
    if (name !== undefined && name.trim() !== "") names.add(name);
  };

  if (thing.kind === "zone") {
    for (const zone of project.zoneDefinitions) {
      if (zone.adjacency.some((link) => link.zoneId === thing.id || link.targetZoneId === thing.id))
        add(zone.name);
    }
  } else if (thing.kind === "piece") {
    const instanceIds = new Set<string>();
    for (const layout of project.layouts) {
      for (const component of layout.components) {
        if (component.definitionId === thing.id) instanceIds.add(component.id);
      }
    }
    for (const zone of project.zoneDefinitions) {
      if (
        zone.host.kind !== "table" &&
        (zone.host.componentId === thing.id || instanceIds.has(zone.host.componentId))
      ) {
        add(zone.name);
      }
    }
  } else if (thing.kind === "attribute") {
    for (const face of project.cardLayouts ?? []) {
      const used =
        face.regions.some(
          (region) => region.fieldAttributeId === thing.id || region.style?.colorBy === thing.id,
        ) || Object.hasOwn(face.valueStyles ?? {}, thing.id);
      if (used) add(face.name);
    }
    for (const piece of project.componentDefinitions) {
      if (piece.appearance?.kind !== "card") continue;
      for (const face of [piece.appearance.front, piece.appearance.back]) {
        if (!Object.hasOwn(face.fields, thing.id)) continue;
        const layout = (project.cardLayouts ?? []).find(
          (candidate) => candidate.id === face.layoutId,
        );
        add(layout?.name ?? face.title);
      }
    }
  } else if (thing.kind === "cardFace") {
    for (const piece of project.componentDefinitions) {
      if (
        piece.appearance?.kind === "card" &&
        (piece.appearance.front.layoutId === thing.id ||
          piece.appearance.back.layoutId === thing.id)
      ) {
        add(displayPieceName(piece));
      }
    }
  }

  addNamedUses(project.sheets ?? [], thing.kind, thing.id, add);
  addLayoutUses(project, thing, add);
  addRuleUses(project, thing.kind, thing.id, add);
  return [...names];
}
