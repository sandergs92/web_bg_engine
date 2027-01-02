import type {
  AttributeDefinition,
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentAppearance,
  ComponentDefinition,
  ComponentStateDefinition,
  ClauseDefinition,
  Project,
  SheetDefinition,
  SetupStep,
  ZoneDefinition,
} from "@web-bg/engine";

function stripAttribute(attribute: AttributeDefinition): AttributeDefinition {
  const copy = { ...attribute };
  delete copy.audience;
  return copy;
}

function stripState(state: ComponentStateDefinition): ComponentStateDefinition {
  const copy = { ...state };
  delete copy.side;
  delete copy.look;
  return copy;
}

function stripCardFace(face: CardFace): CardFace {
  const copy = { ...face, image: null };
  delete copy.style;
  return copy;
}

function stripRegion(region: CardRegionDefinition): CardRegionDefinition {
  const copy = { ...region };
  delete copy.style;
  return copy;
}

function stripFace(face: CardFaceLayoutDefinition): CardFaceLayoutDefinition {
  const copy = {
    ...face,
    regions: face.regions.map(stripRegion),
  };
  delete copy.valueStyles;
  return copy;
}

function stripComponent(piece: ComponentDefinition): ComponentDefinition {
  const copy = {
    ...piece,
    attributes: piece.attributes.map(stripAttribute),
    states: piece.states.map(stripState),
  };
  delete copy.name;
  copy.icons = piece.icons.map((icon) => {
    const copy = { ...icon };
    delete copy.picture;
    return copy;
  });
  if (piece.appearance?.kind === "token") {
    delete copy.appearance;
  } else if (piece.appearance?.kind === "board") {
    copy.appearance = { kind: "board", image: "" };
  } else if (piece.appearance?.kind === "card") {
    copy.appearance = {
      ...piece.appearance,
      front: stripCardFace(piece.appearance.front),
      back: stripCardFace(piece.appearance.back),
    };
  }
  return copy;
}

function stripZone(zone: ZoneDefinition): ZoneDefinition {
  const copy = { ...zone };
  delete copy.shownInPlay;
  delete copy.sides;
  delete copy.cellNames;
  delete copy.otherPlaces;
  delete copy.stackEqual;
  delete copy.topVisible;
  if (copy.grid !== undefined) {
    const grid = { ...copy.grid };
    delete grid.cells;
    delete grid.missing;
    copy.grid = grid;
  }
  return copy;
}

function stripSheet(sheet: SheetDefinition): SheetDefinition {
  const copy = { ...sheet };
  delete copy.shownInPlay;
  copy.rows = sheet.rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    label: row.label,
  }));
  return copy;
}

/** Remove only the presentation fields assigned to Part B; Part E data stays intact. */
export function stripPresentation(project: Project): Project {
  const copy = structuredClone(project);
  copy.componentDefinitions = copy.componentDefinitions.map(stripComponent);
  copy.zoneDefinitions = copy.zoneDefinitions.map(stripZone);
  if (copy.cardLayouts !== undefined) copy.cardLayouts = copy.cardLayouts.map(stripFace);
  if (copy.sheets !== undefined) copy.sheets = copy.sheets.map(stripSheet);
  if (copy.assets !== undefined) {
    copy.assets = copy.assets.map((asset) => {
      const copy = { ...asset };
      delete copy.oneColour;
      return copy;
    });
  }
  return copy;
}

function cardFaceSnapshot(face: CardFace): unknown {
  return { image: face.image, style: face.style };
}

function appearanceSnapshot(appearance: ComponentAppearance | undefined): unknown {
  if (appearance === undefined || appearance.kind === "die") return undefined;
  if (appearance.kind === "token") {
    return {
      kind: appearance.kind,
      shape: appearance.shape,
      color: appearance.color,
      customShape: appearance.customShape,
    };
  }
  if (appearance.kind === "board") return { kind: appearance.kind, image: appearance.image };
  return {
    kind: appearance.kind,
    front: cardFaceSnapshot(appearance.front),
    back: cardFaceSnapshot(appearance.back),
  };
}

/** The Part B fields compared after the browser rebuild, with IDs retained for mapping. */
export function presentationSnapshot(project: Project): unknown {
  return {
    components: project.componentDefinitions.map((piece) => ({
      id: piece.id,
      name: piece.name,
      attributes: piece.attributes.map((attribute) => ({
        id: attribute.id,
        audience: attribute.audience,
      })),
      states: piece.states.map((state) => ({ id: state.id, side: state.side, look: state.look })),
      appearance: appearanceSnapshot(piece.appearance),
      symbolPictures: piece.icons.map((icon) => ({
        id: icon.id,
        picture: icon.picture ?? null,
      })),
    })),
    zones: project.zoneDefinitions.map((zone) => ({
      id: zone.id,
      shownInPlay: zone.shownInPlay,
      grid:
        zone.grid === undefined
          ? undefined
          : {
              rows: zone.grid.rows,
              columns: zone.grid.columns,
              cells: zone.grid.cells ?? "square",
              missing: zone.grid.missing ?? [],
            },
      sides: zone.sides ?? {},
      cellNames: zone.cellNames ?? null,
      otherPlaces: zone.otherPlaces,
      stackEqual: zone.stackEqual,
      topVisible: zone.topVisible === true ? true : undefined,
    })),
    cardLayouts: project.cardLayouts?.map((face) => ({
      id: face.id,
      regions: face.regions.map((region) => ({ id: region.id, style: region.style })),
      valueStyles: face.valueStyles,
    })),
    pictures: project.assets?.map((asset) => ({
      id: asset.id,
      oneColour: asset.oneColour ?? false,
    })),
    sheets: project.sheets?.map((sheet) => ({
      id: sheet.id,
      name: sheet.name,
      shape: sheet.shape,
      rows: sheet.rows,
      shownInPlay: sheet.shownInPlay,
    })),
  };
}

export type RuleSet = Pick<
  Project,
  | "rulebook"
  | "attributes"
  | "seatAttributes"
  | "seatRange"
  | "derivedValues"
  | "coreActions"
  | "standingRules"
  | "phases"
  | "effectTemplates"
  | "vocabulary"
  | "scoring"
  | "ruleConfig"
> & {
  id: string;
  ids: Record<string, string>;
  states?: Record<string, string>;
  setupScript?: SetupStep[];
  setupScripts?: Record<string, SetupStep[]>;
  cards?: Record<
    string,
    {
      attributes: AttributeDefinition[];
      clauses: ClauseDefinition[];
    }
  >;
};

interface RuleReferences {
  components: Set<string>;
  zones: Set<string>;
  sheets: Set<string>;
}

interface KnownIds {
  components: ReadonlySet<string>;
  zones: ReadonlySet<string>;
  sheets: ReadonlySet<string>;
  seats: ReadonlySet<string>;
}

type CollectionKind = "components" | "zones" | "seats";

const noKnownIds: KnownIds = {
  components: new Set(),
  zones: new Set(),
  sheets: new Set(),
  seats: new Set(),
};

const collectionKinds = new Set([
  "forEach",
  "filter",
  "count",
  "sum",
  "most",
  "ties",
  "at",
  "distinct",
  "groups",
]);

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function literal(value: unknown): unknown {
  const record = object(value);
  return record?.kind === "literal" ? record.value : undefined;
}

function addLiteralIds(value: unknown, key: string, references: RuleReferences): void {
  const actual = literal(value);
  if (typeof actual !== "string") return;
  if (key === "componentId" || key === "componentDefinitionId") {
    references.components.add(actual);
  }
  if (["zoneId", "toZoneId", "sourceZoneId", "targetZoneId"].includes(key)) {
    references.zones.add(actual);
  }
  if (key === "sheetId") references.sheets.add(actual);
}

function addRawIds(record: Record<string, unknown>, references: RuleReferences): void {
  for (const key of ["componentId", "componentDefinitionId"]) {
    const value = record[key];
    if (typeof value === "string") references.components.add(value);
  }
  for (const key of ["zoneId", "toZoneId", "sourceZoneId", "targetZoneId"]) {
    const value = record[key];
    if (typeof value === "string") references.zones.add(value);
  }
  if (typeof record.sheetId === "string") references.sheets.add(record.sheetId);
}

function isItem(value: unknown): boolean {
  return object(value)?.kind === "item";
}

function effectCollectionKind(value: unknown): CollectionKind | null {
  if (Array.isArray(value)) {
    for (const child of value) {
      const kind = effectCollectionKind(child);
      if (kind !== null) return kind;
    }
    return null;
  }
  const record = object(value);
  if (record === null) return null;
  const holder = object(record.holder);
  if (holder?.kind === "seat" && isItem(holder.seatId)) return "seats";
  if (holder?.kind === "component" && isItem(holder.componentId)) return "components";
  if (isItem(record.componentId) || isItem(record.componentDefinitionId)) return "components";
  if (isItem(record.zoneId) || isItem(record.toZoneId) || isItem(record.sourceZoneId)) {
    return "zones";
  }
  if (isItem(record.seatId)) return "seats";
  for (const child of Object.values(record)) {
    const kind = effectCollectionKind(child);
    if (kind !== null) return kind;
  }
  return null;
}

function addCollectionIds(
  value: unknown,
  references: RuleReferences,
  known: KnownIds,
  kind: CollectionKind | "auto" = "auto",
): void {
  const ids = literal(value);
  if (!Array.isArray(ids)) return;
  for (const id of ids) {
    if (typeof id !== "string" || kind === "seats") continue;
    if (kind === "zones" || (kind === "auto" && !known.components.has(id) && known.zones.has(id))) {
      references.zones.add(id);
    } else if (kind === "auto" && !known.components.has(id) && known.sheets.has(id)) {
      references.sheets.add(id);
    } else if (kind === "auto" && !known.components.has(id) && known.seats.has(id)) {
      continue;
    } else {
      references.components.add(id);
    }
  }
}

function collectReferences(
  value: unknown,
  references: RuleReferences,
  key = "",
  known: KnownIds = noKnownIds,
): void {
  if (Array.isArray(value)) {
    for (const child of value) collectReferences(child, references, "", known);
    return;
  }
  const record = object(value);
  if (record === null) return;
  addLiteralIds(value, key, references);
  addRawIds(record, references);
  const concept = object(record.concept);
  if (concept?.kind === "zone" && typeof concept.id === "string") {
    references.zones.add(concept.id);
  }
  if (record.kind === "forEach") {
    addCollectionIds(record.of, references, known, effectCollectionKind(record.do) ?? "components");
  } else if (typeof record.kind === "string" && collectionKinds.has(record.kind)) {
    addCollectionIds(record.of, references, known);
  }
  if (record.of !== undefined && record.move !== undefined) {
    addCollectionIds(record.of, references, known, effectCollectionKind(record.move) ?? "auto");
  }
  const select = object(record.select);
  if (select !== null) {
    for (const field of ["of", "initial"]) {
      addCollectionIds(select[field], references, known, "components");
    }
  }
  for (const [childKey, child] of Object.entries(record)) {
    collectReferences(child, references, childKey, known);
  }
}

function tableSeatIds(table: Project): Set<string> {
  const ids = new Set<string>();
  for (const layout of table.layouts) {
    for (const zone of layout.zones) {
      if (zone.seatId !== null) ids.add(zone.seatId);
    }
    for (const piece of layout.components) {
      if (piece.owner !== null) ids.add(piece.owner);
    }
  }
  return ids;
}

function knownIds(table: Project): KnownIds {
  const components = new Set(
    table.layouts.flatMap((layout) => layout.components.map((piece) => piece.id)),
  );
  const sheets = new Set((table.sheets ?? []).map((sheet) => sheet.id));
  const zones = new Set([
    ...table.zoneDefinitions.map((zone) => zone.id),
    ...table.layouts.flatMap((layout) =>
      layout.zones.flatMap((zone) => [zone.id, zone.definitionId]),
    ),
  ]);
  return { components, zones, sheets, seats: tableSeatIds(table) };
}

export interface IdMaps {
  components: Map<string, string>;
  zones: Map<string, string>;
  sheets: Map<string, string>;
}

function idMaps(table: Project, rules: RuleSet): IdMaps {
  const maps: IdMaps = {
    components: new Map(),
    zones: new Map(),
    sheets: new Map(),
  };
  for (const [id, name] of Object.entries(rules.ids)) {
    const matches: { kind: keyof IdMaps; oldId: string }[] = [
      ...table.componentDefinitions
        .filter((piece) => piece.name === name)
        .map((piece) => ({ kind: "components" as const, oldId: piece.id })),
      ...table.zoneDefinitions
        .filter((zone) => zone.name === name)
        .map((zone) => ({ kind: "zones" as const, oldId: zone.id })),
      ...(table.sheets ?? [])
        .filter((sheet) => sheet.name === name)
        .map((sheet) => ({ kind: "sheets" as const, oldId: sheet.id })),
    ];
    if (matches.length === 0) throw new Error(`Missing name “${name}” for ID “${id}”.`);
    if (matches.length > 1) throw new Error(`Name “${name}” occurs twice; choose one item.`);
    const match = matches[0]!;
    maps[match.kind].set(match.oldId, id);
  }
  return maps;
}

function unique(ids: readonly string[], label: string): void {
  if (new Set(ids).size === ids.length) return;
  throw new Error(`The table has duplicate ${label} IDs after assigning rule IDs.`);
}

function remapStateReferences(
  value: unknown,
  mappings: ReadonlyMap<string, string>,
  context = false,
  root = true,
): void {
  if (Array.isArray(value)) {
    for (const child of value) remapStateReferences(child, mappings, context, false);
    return;
  }
  const record = object(value);
  if (record === null) return;
  const kind = record.kind;
  const nested = context || kind === "setState" || kind === "componentState";
  for (const [key, child] of Object.entries(record)) {
    if (root && key === "layouts") continue;
    if (key === "state" && typeof child === "string") {
      record.state = mappings.get(child) ?? child;
      continue;
    }
    if (key === "value" && nested && kind === "literal" && typeof child === "string") {
      record.value = mappings.get(child) ?? child;
      continue;
    }
    remapStateReferences(child, mappings, nested, false);
  }
}

function remapStates(table: Project, states: Record<string, string> | undefined): Project {
  if (states === undefined) return table;
  const next = structuredClone(table);
  const required = Object.entries(states);
  const perPiece = new Map<string, Map<string, string>>();
  const candidates = new Map<string, Set<string>>();
  for (const piece of next.componentDefinitions) {
    const mappings = new Map<string, string>();
    const found = new Set<string>();
    for (const [stateId, visibleName] of required) {
      const matches = piece.states.filter((state) => state.name === visibleName);
      if (matches.length > 1) {
        throw new Error(`State name “${visibleName}” occurs twice on “${piece.name ?? piece.id}”.`);
      }
      if (matches.length === 0) continue;
      const state = matches[0]!;
      found.add(stateId);
      mappings.set(state.id, stateId);
      const targets = candidates.get(state.id) ?? new Set<string>();
      targets.add(stateId);
      candidates.set(state.id, targets);
      state.id = stateId;
    }
    if (found.size > 0 && found.size !== required.length) {
      const missing = required.find(([id]) => !found.has(id))?.[1];
      throw new Error(`Missing state “${missing}” on “${piece.name ?? piece.id}”.`);
    }
    perPiece.set(piece.id, mappings);
  }
  const global = new Map<string, string>();
  for (const [oldId, targets] of candidates) {
    if (targets.size === 1) global.set(oldId, [...targets][0]!);
  }
  remapStateReferences(next, global);
  for (const layout of next.layouts) {
    for (const piece of layout.components) {
      const mappings = perPiece.get(piece.definitionId);
      if (piece.state !== null && mappings?.has(piece.state) === true) {
        piece.state = mappings.get(piece.state) ?? piece.state;
      }
    }
  }
  return next;
}

/** Apply all handwritten ID assignments together so existing IDs can exchange places. */
export function remapTable(table: Project, maps: IdMaps, states?: Record<string, string>): Project {
  const instanceIds = new Map<string, string>();
  for (const layout of table.layouts) {
    for (const piece of layout.components) {
      const definitionId = maps.components.get(piece.definitionId);
      if (definitionId === undefined || piece.id !== piece.definitionId) continue;
      instanceIds.set(piece.id, definitionId);
    }
  }

  const next = structuredClone(table);
  next.componentDefinitions = next.componentDefinitions.map((piece) => ({
    ...piece,
    id: maps.components.get(piece.id) ?? piece.id,
  }));
  next.zoneDefinitions = next.zoneDefinitions.map((zone) => ({
    ...zone,
    id: maps.zones.get(zone.id) ?? zone.id,
    host:
      zone.host.kind === "component" || zone.host.kind === "board"
        ? {
            ...zone.host,
            componentId: instanceIds.get(zone.host.componentId) ?? zone.host.componentId,
          }
        : zone.host,
    adjacency: zone.adjacency.map((link) => ({
      ...link,
      zoneId: maps.zones.get(link.zoneId) ?? link.zoneId,
      targetZoneId: maps.zones.get(link.targetZoneId) ?? link.targetZoneId,
    })),
  }));
  next.derivedValues = next.derivedValues.map((value) => ({
    ...value,
    ...(value.pins === undefined
      ? {}
      : {
          pins: value.pins.map((pin) =>
            pin.target.kind === "zone"
              ? {
                  ...pin,
                  target: {
                    ...pin.target,
                    zoneId: maps.zones.get(pin.target.zoneId) ?? pin.target.zoneId,
                  },
                }
              : {
                  ...pin,
                  target: {
                    ...pin.target,
                    componentDefinitionId:
                      maps.components.get(pin.target.componentDefinitionId) ??
                      pin.target.componentDefinitionId,
                  },
                },
          ),
        }),
    ...(value.highlight === undefined
      ? {}
      : {
          highlight:
            typeof value.highlight === "object" && value.highlight !== null
              ? {
                  ...value.highlight,
                  zoneId: maps.zones.get(value.highlight.zoneId) ?? value.highlight.zoneId,
                }
              : value.highlight,
        }),
  }));
  if (next.sheets !== undefined) {
    next.sheets = next.sheets.map((sheet) => ({
      ...sheet,
      id: maps.sheets.get(sheet.id) ?? sheet.id,
    }));
  }
  next.vocabulary = next.vocabulary.map((entry) => ({
    ...entry,
    concept:
      entry.concept.kind === "zone"
        ? {
            ...entry.concept,
            id: maps.zones.get(entry.concept.id) ?? entry.concept.id,
          }
        : entry.concept,
  }));
  unique(
    next.componentDefinitions.map((piece) => piece.id),
    "piece",
  );
  unique(
    next.zoneDefinitions.map((zone) => zone.id),
    "zone",
  );
  unique(
    (next.sheets ?? []).map((sheet) => sheet.id),
    "score sheet",
  );

  next.layouts = next.layouts.map((layout) => {
    const components = layout.components.map((piece) => {
      const definitionId = maps.components.get(piece.definitionId) ?? piece.definitionId;
      const id = instanceIds.get(piece.id) ?? piece.id;
      return {
        ...piece,
        id,
        definitionId,
        zoneId: maps.zones.get(piece.zoneId) ?? piece.zoneId,
        childZoneIds: piece.childZoneIds.map((zoneId) => maps.zones.get(zoneId) ?? zoneId),
      };
    });
    unique(
      components.map((piece) => piece.id),
      "placed piece",
    );
    return {
      ...layout,
      components,
      zones: layout.zones.map((zone) => ({
        ...zone,
        id: maps.zones.get(zone.id) ?? zone.id,
        definitionId: maps.zones.get(zone.definitionId) ?? zone.definitionId,
        componentIds: zone.componentIds.map((id) => instanceIds.get(id) ?? id),
      })),
    };
  });
  return remapStates(next, states);
}

/** Merge handwritten rules and reject a table that cannot satisfy their references. */
/** A setup for a layout that does not exist would be lost without a word. */
function assertSetupLayouts(table: Project, byLayout: Record<string, SetupStep[]>): void {
  for (const name of Object.keys(byLayout)) {
    if (table.layouts.some((layout) => layout.name === name)) continue;
    throw new Error(`The rules have a setup for the missing layout “${name}”.`);
  }
}

export function mergeRules(table: Project, rules: RuleSet): Project {
  const renamed = remapTable(table, idMaps(table, rules), rules.states);
  const references: RuleReferences = {
    components: new Set(),
    zones: new Set(),
    sheets: new Set(),
  };
  collectReferences(rules, references, "", knownIds(renamed));
  const componentIds = new Set(
    renamed.layouts.flatMap((layout) => layout.components.map((piece) => piece.id)),
  );
  const zoneIds = new Set(renamed.zoneDefinitions.map((zone) => zone.id));
  for (const id of references.components) {
    if (!componentIds.has(id)) throw new Error(`Missing piece ID “${id}” required by the rules.`);
  }
  for (const id of references.zones) {
    const placed = renamed.layouts.some((layout) =>
      layout.zones.some((zone) => zone.id === id || zone.definitionId === id),
    );
    if (!zoneIds.has(id) || !placed) {
      throw new Error(`Missing zone ID “${id}” required by the rules.`);
    }
  }
  for (const id of references.sheets) {
    if (!(renamed.sheets ?? []).some((sheet) => sheet.id === id)) {
      throw new Error(`Missing score sheet ID “${id}” required by the rules.`);
    }
  }
  const { id, setupScript, setupScripts, ids: _ids, states: _states, cards, ...fields } = rules;
  void _ids;
  void _states;
  if (setupScripts !== undefined) assertSetupLayouts(renamed, setupScripts);
  for (const cardId of Object.keys(cards ?? {})) {
    if (!renamed.componentDefinitions.some((piece) => piece.id === cardId)) {
      throw new Error(`Missing piece ID “${cardId}” required by the cards.`);
    }
  }
  return {
    ...renamed,
    ...structuredClone(fields),
    componentDefinitions: renamed.componentDefinitions.map((piece) => {
      const card = cards?.[piece.id];
      if (card === undefined) return piece;
      return {
        ...piece,
        attributes: structuredClone(card.attributes),
        clauses: structuredClone(card.clauses),
      };
    }),
    id,
    layouts: renamed.layouts.map((layout) => ({
      ...layout,
      setupScript: structuredClone(setupScripts?.[layout.name] ?? setupScript ?? []),
    })),
  };
}
