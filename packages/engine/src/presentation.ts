import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentDefinition,
  DerivedValueDefinition,
  FacePattern,
  Project,
  SymbolName,
  TokenShape,
  ZoneDefinition,
} from "./types.js";

export const SYMBOL_NAMES = [
  "heart", "diamond", "club", "spade", "star", "crown", "shield",
  "sword", "skull", "coin", "drop", "flame", "leaf", "bolt", "wheat",
  "cow", "bread", "cup", "gear", "factory", "fruit", "tower",
] as const satisfies readonly SymbolName[];

export const FACE_PATTERNS = [
  "plain", "lattice", "stripes", "dots", "rays",
] as const satisfies readonly FacePattern[];

export const TOKEN_SHAPES = [
  "pawn", "meeple", "custom", "cross", "ring", "disc", "square",
  "cube", "cylinder", "crown",
] as const satisfies readonly TokenShape[];

const CSS_COLOURS: ReadonlySet<string> = new Set([
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ",
  "blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk ",
  "crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ",
  "darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ",
  "darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue ",
  "dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ",
  "gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ",
  "lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ",
  "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ",
  "lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen ",
  "magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ",
  "mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream ",
  "mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ",
  "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum ",
  "powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ",
  "seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen ",
  "steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen ",
].join("").trim().split(" "));

function fail(label: string, problem: string): never {
  throw new Error(`${label} ${problem}`);
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function boolean(value: unknown, label: string): void {
  if (value !== undefined && typeof value !== "boolean") {
    fail(label, "must be a boolean.");
  }
}

function nonEmpty(value: unknown, label: string): void {
  if (typeof value !== "string" || value.length === 0) {
    fail(label, "must be a non-empty string.");
  }
}

function audience(value: unknown, label: string): void {
  if (value !== undefined && value !== "players" && value !== "helper") {
    fail(label, 'must be "players" or "helper".');
  }
}

function enumeration(value: unknown, allowed: readonly string[], label: string): void {
  if (typeof value !== "string" || !allowed.includes(value)) {
    fail(label, `must be one of ${allowed.join(", ")}.`);
  }
}

function colour(value: unknown, label: string): void {
  if (typeof value !== "string" || !(/^#[0-9a-fA-F]{6}$/.test(value) || CSS_COLOURS.has(value.toLowerCase()))) {
    fail(label, "must be #rrggbb or a CSS colour name.");
  }
}

function validateOtherPlaces(zone: ZoneDefinition): void {
  const places: unknown = zone.otherPlaces;
  if (places === undefined) return;
  const label = `Zone "${zone.id}" otherPlaces`;
  if (
    zone.perSeat !== true ||
    (zone.visibility !== "public" && zone.topVisible !== true)
  ) {
    fail(label, "requires a public per-player zone or a top-visible per-player zone.");
  }
  if (!Array.isArray(places) || places.length < 1 || places.length > 5) {
    fail(label, "must contain one to five rectangles.");
  }
  for (const [index, value] of (places as unknown[]).entries()) {
    const place = object(value);
    if (place === null) fail(`${label} ${index}`, "must be a rectangle.");
    for (const key of ["x", "y", "width", "height"] as const) {
      if (!finiteNumber(place[key])) {
        fail(`${label} ${index} ${key}`, "must be a finite number.");
      }
    }
    if ((place.width as number) <= 0 || (place.height as number) <= 0) {
      fail(`${label} ${index}`, "must have positive size.");
    }
  }
}

function validateGridPresentation(zone: ZoneDefinition): void {
  const label = `Zone "${zone.id}"`;
  const sizedGrid = zone.type === "grid" && zone.grid !== undefined;
  if (zone.sides !== undefined) {
    const sides = object(zone.sides);
    if (sides === null) fail(`${label} sides`, "must be an object.");
    if (!sizedGrid) fail(`${label} sides`, "requires a grid with a set size.");
    for (const side of ["top", "bottom", "left", "right"] as const) {
      if (sides[side] !== undefined) colour(sides[side], `${label} sides ${side}`);
    }
  }
  if (zone.cellNames === undefined) return;
  const names = object(zone.cellNames);
  if (names === null) fail(`${label} cellNames`, "must be an object.");
  if (!sizedGrid) fail(`${label} cellNames`, "requires a grid with a set size.");
  enumeration(names.rows, ["numbers", "letters"], `${label} cellNames rows`);
  enumeration(names.columns, ["numbers", "letters"], `${label} cellNames columns`);
  if (names.rows === names.columns) {
    fail(`${label} cellNames`, "rows and columns must use different kinds.");
  }
  boolean(names.fromBottom, `${label} cellNames fromBottom`);
}

function validateFaceStyle(face: CardFace, label: string): void {
  const style = object(face.style);
  if (face.style !== undefined && style === null) fail(label, "style must be an object.");
  if (style === null) return;
  colour(style.background, `${label} style background`);
  colour(style.accent, `${label} style accent`);
  enumeration(style.pattern, FACE_PATTERNS, `${label} style pattern`);
}

function validateRegionStyle(
  region: CardRegionDefinition,
  layoutId: string,
  attributes: ReadonlySet<string>,
): void {
  const label = `Card region "${region.id}"`;
  const style = object(region.style);
  if (region.style !== undefined && style === null) fail(label, "style must be an object.");
  if (style === null) return;
  if (style.size !== undefined && (typeof style.size !== "number" || !Number.isFinite(style.size) || style.size <= 0)) {
    fail(`${label} style size`, "must be a positive finite number.");
  }
  if (style.weight !== undefined) enumeration(style.weight, ["regular", "bold"], `${label} style weight`);
  if (style.align !== undefined) enumeration(style.align, ["left", "center", "right"], `${label} style align`);
  if (style.valign !== undefined) enumeration(style.valign, ["top", "middle", "bottom"], `${label} style valign`);
  if (style.rotate !== undefined && style.rotate !== 0 && style.rotate !== 180) {
    fail(`${label} style rotate`, "must be 0 or 180.");
  }
  if (style.color !== undefined) colour(style.color, `${label} style color`);
  if (style.fill !== undefined && typeof style.fill !== "boolean") {
    fail(`${label} style fill`, "must be a boolean.");
  }
  if (style.colorBy !== undefined) {
    nonEmpty(style.colorBy, `${label} style colorBy`);
    if (!attributes.has(style.colorBy as string)) {
      fail(`${label} style colorBy`, `references unknown attribute "${String(style.colorBy)}" for card layout "${layoutId}".`);
    }
  }
}

function validateValueStyles(
  layout: CardFaceLayoutDefinition,
  attributes: ReadonlySet<string>,
): void {
  const styles: unknown = layout.valueStyles;
  if (styles === undefined) return;
  const entries = object(styles);
  if (entries === null) fail(`Card layout "${layout.id}" valueStyles`, "must be an object.");
  for (const [attributeId, byValue] of Object.entries(entries)) {
    const label = `Card layout "${layout.id}" valueStyles attribute "${attributeId}"`;
    if (!attributes.has(attributeId)) fail(label, "names an unknown attribute for this card layout.");
    const values = object(byValue);
    if (values === null) fail(label, "must contain an object of value styles.");
    for (const [value, styleValue] of Object.entries(values)) {
      const styleLabel = `${label} value "${value}"`;
      const style = object(styleValue);
      if (style === null) fail(styleLabel, "must be an object.");
      if (style.text !== undefined && typeof style.text !== "string") fail(`${styleLabel} text`, "must be a string.");
      if (style.symbol !== undefined) {
        if (typeof style.symbol === "string" && style.symbol.startsWith("asset:")) {
          nonEmpty(style.symbol.slice("asset:".length), `${styleLabel} symbol`);
        } else {
          enumeration(style.symbol, SYMBOL_NAMES, `${styleLabel} symbol`);
        }
      }
      if (style.color !== undefined) colour(style.color, `${styleLabel} color`);
    }
  }
}

/** Every attribute a card can show. A layout may be authored before a card uses it. */
function cardAttributes(project: Project): Set<string> {
  const attributes = new Set<string>();
  for (const definition of project.componentDefinitions) {
    for (const attribute of definition.attributes) attributes.add(attribute.id);
    if (definition.appearance?.kind !== "card") continue;
    for (const face of [definition.appearance.front, definition.appearance.back]) {
      for (const key of Object.keys(object(face.fields) ?? {})) attributes.add(key);
    }
  }
  return attributes;
}

function validatePins(project: Project, derived: DerivedValueDefinition): void {
  const pins: unknown = derived.pins;
  if (pins === undefined) return;
  if (!Array.isArray(pins)) fail(`Derived value "${derived.id}" pins`, "must be an array.");
  for (let index = 0; index < pins.length; index += 1) {
    const value: unknown = pins[index];
    const pin = object(value);
    const rawLabel = pin?.label;
    const label = typeof rawLabel === "string" && rawLabel.length > 0
      ? `Pin "${rawLabel}" in derived value "${derived.id}"`
      : `Derived value "${derived.id}" pin ${index}`;
    if (pin === null) fail(label, "must be an object.");
    nonEmpty(pin.label, `${label} label`);
    if (pin.icon !== undefined && typeof pin.icon !== "string") fail(`${label} icon`, "must be a string.");
    if (
      typeof pin.icon === "string" &&
      pin.icon.startsWith("asset:") &&
      pin.icon.length === "asset:".length
    ) {
      fail(`${label} icon`, "must name a picture.");
    }
    const target = object(pin.target);
    if (target === null) fail(`${label} target`, "must be an object.");
    if (target.kind === "zone") {
      nonEmpty(target.zoneId, `${label} target zoneId`);
      const zone = project.zoneDefinitions.find((candidate) => candidate.id === target.zoneId);
      if (zone === undefined) fail(`${label} target`, `references unknown zone "${String(target.zoneId)}".`);
      if (derived.perSeat === true && zone.perSeat !== true) {
        fail(`${label} target`, `must use per-seat zone "${zone.id}" for a per-seat derived value.`);
      }
    } else if (target.kind === "component") {
      nonEmpty(target.componentDefinitionId, `${label} target componentDefinitionId`);
      if (!project.componentDefinitions.some((candidate) => candidate.id === target.componentDefinitionId)) {
        fail(`${label} target`, `references unknown component definition "${String(target.componentDefinitionId)}".`);
      }
      if (derived.perSeat === true) fail(`${label} target`, `component definition "${String(target.componentDefinitionId)}" cannot be used by a per-seat derived value; use a per-seat zone.`);
    } else {
      fail(`${label} target`, 'kind must be "zone" or "component".');
    }
    if (pin.outOf !== undefined) {
      nonEmpty(pin.outOf, `${label} outOf`);
      if (pin.outOf === derived.id) fail(`${label} outOf`, "must name another derived value.");
      const other = project.derivedValues.find((candidate) => candidate.id === pin.outOf);
      if (other === undefined) fail(`${label} outOf`, `references unknown derived value "${String(pin.outOf)}".`);
      if ((other.perSeat === true) !== (derived.perSeat === true)) {
        fail(`${label} outOf`, `derived value "${other.id}" does not have the same perSeat setting.`);
      }
    }
  }
}

function validateHighlight(project: Project, derived: DerivedValueDefinition): void {
  const highlight: unknown = derived.highlight;
  if (highlight === undefined || typeof highlight === "boolean") return;
  const label = `Derived value "${derived.id}" highlight`;
  const target = object(highlight);
  if (target === null) fail(label, "must be a boolean or an object with zoneId.");
  nonEmpty(target.zoneId, `${label} zoneId`);
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === target.zoneId);
  if (zone === undefined) {
    fail(label, `references unknown zone "${String(target.zoneId)}".`);
  }
  if (zone.type !== "grid") fail(label, `must reference grid zone "${zone.id}".`);
}

function validateToken(definition: ComponentDefinition): void {
  const appearance = definition.appearance;
  if (appearance?.kind !== "token") return;
  const label = `Component "${definition.id}" token appearance`;
  enumeration(appearance.shape, TOKEN_SHAPES, label);
  colour(appearance.color, `${label} color`);
  const customShape: unknown = appearance.customShape;
  if (appearance.shape === "custom") {
    if (!Array.isArray(customShape)) fail(label, "customShape must be an array for a custom token.");
    for (const value of customShape as unknown[]) {
      const point = object(value);
      if (point === null || typeof point.x !== "number" || !Number.isFinite(point.x) || typeof point.y !== "number" || !Number.isFinite(point.y)) {
        fail(label, "customShape must contain finite Point records.");
      }
    }
  } else if (customShape !== null) {
    fail(label, "customShape must be null for non-custom tokens.");
  }
}

function allowedAssetDataUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const header = value.slice(0, 256);
  const comma = header.indexOf(",");
  if (comma < 0 || value.length <= comma + 1) return false;
  return /^data:image\/(?:png|jpeg|webp|svg\+xml)(?:;[^,]*)?$/i.test(
    header.slice(0, comma),
  );
}

function validateImageReference(
  value: unknown,
  label: string,
  assetIds: ReadonlySet<string>,
): void {
  if (typeof value !== "string") fail(label, "must be a URL or null.");
  if (!value.startsWith("asset:")) return;
  const id = value.slice("asset:".length);
  if (!assetIds.has(id)) fail(label, `references unknown picture "${id}".`);
}

function validateAssets(project: Project, allowMissingAssets: boolean): void {
  const assets: unknown = project.assets;
  if (assets !== undefined && !Array.isArray(assets)) {
    fail("Project pictures", "must be an array.");
  }
  const assetIds = new Set<string>();
  for (const value of (assets ?? []) as unknown[]) {
    const asset = object(value);
    if (asset === null) fail("Project picture", "must be an object.");
    const label = `Project picture "${String(asset.id)}"`;
    nonEmpty(asset.id, label);
    nonEmpty(asset.name, label);
    nonEmpty(asset.data, label);
    boolean(asset.oneColour, label);
    if (assetIds.has(asset.id as string)) fail(label, "has a duplicate ID.");
    if (!allowedAssetDataUrl(asset.data)) {
      fail(label, "data must be a PNG, JPEG, WebP or SVG data URL.");
    }
    assetIds.add(asset.id as string);
  }
  if (assets === undefined && allowMissingAssets) return;
  for (const definition of project.componentDefinitions) {
    for (const icon of definition.icons) {
      if (icon.picture !== undefined) {
        if (typeof icon.picture !== "string" || !icon.picture.startsWith("asset:")) {
          fail(`Component "${definition.id}" symbol picture`, "must be an asset reference.");
        }
        validateImageReference(
          icon.picture,
          `Component "${definition.id}" symbol picture`,
          assetIds,
        );
      }
    }
    const appearance = definition.appearance;
    if (appearance?.kind === "board") {
      validateImageReference(
        appearance.image,
        `Component "${definition.id}" board picture`,
        assetIds,
      );
    }
    if (appearance?.kind !== "card") continue;
    for (const side of ["front", "back"] as const) {
      const image = appearance[side].image;
      if (image !== null) {
        validateImageReference(
          image,
          `Component "${definition.id}" ${side} picture`,
          assetIds,
        );
      }
    }
  }
  for (const derived of project.derivedValues) {
    if (!Array.isArray(derived.pins)) continue;
    for (const pin of derived.pins) {
      if (typeof pin.icon === "string" && pin.icon.startsWith("asset:")) {
        validateImageReference(
          pin.icon,
          `Derived value "${derived.id}" pin picture`,
          assetIds,
        );
      }
    }
  }
  for (const layout of project.cardLayouts ?? []) {
    const styles = object(layout.valueStyles);
    if (styles === null) continue;
    for (const byValue of Object.values(styles)) {
      const values = object(byValue);
      if (values === null) continue;
      for (const styleValue of Object.values(values)) {
        const style = object(styleValue);
        if (style === null) continue;
        if (typeof style.symbol === "string" && style.symbol.startsWith("asset:")) {
          validateImageReference(
            style.symbol,
            `Card layout "${layout.id}" value symbol`,
            assetIds,
          );
        }
      }
    }
  }
}

function finiteNumber(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function optionalReference(value: unknown, label: string): void {
  if (value !== undefined) nonEmpty(value, label);
}

function validateSheets(project: Project): void {
  const sheets: unknown = project.sheets;
  if (sheets === undefined) return;
  if (!Array.isArray(sheets)) fail("Project score sheets", "must be an array.");
  const sheetIds = new Set<string>();
  const derived = new Map(project.derivedValues.map((value) => [value.id, value]));
  const attributes = new Set((project.seatAttributes ?? []).map((value) => value.id));
  const actions = new Set(project.coreActions.map((value) => value.id));
  for (const value of sheets) {
    const sheet = object(value);
    if (sheet === null) fail("Project score sheet", "must be an object.");
    const label = `Score sheet "${String(sheet.id)}"`;
    nonEmpty(sheet.id, `${label} id`);
    nonEmpty(sheet.name, `${label} name`);
    if (sheetIds.has(sheet.id as string)) fail(label, "has a duplicate ID.");
    sheetIds.add(sheet.id as string);
    boolean(sheet.shownInPlay, `${label} shownInPlay`);
    const shape = object(sheet.shape);
    if (shape === null || shape.kind !== "rectangle") {
      fail(`${label} shape`, "must be a rectangle.");
    }
    if (
      !finiteNumber(shape.x) ||
      !finiteNumber(shape.y) ||
      !finiteNumber(shape.width) ||
      !finiteNumber(shape.height) ||
      (shape.width as number) <= 0 ||
      (shape.height as number) <= 0
    ) {
      fail(`${label} shape`, "must have finite coordinates and positive finite size.");
    }
    if (!Array.isArray(sheet.rows)) fail(`${label} rows`, "must be an array.");
    const rowIds = new Set<string>();
    for (const value of sheet.rows) {
      const row = object(value);
      if (row === null) fail(`${label} row`, "must be an object.");
      const rowLabel = `Row "${String(row.id)}" in score sheet "${String(sheet.id)}"`;
      nonEmpty(row.id, `${rowLabel} id`);
      nonEmpty(row.label, `${rowLabel} label`);
      if (rowIds.has(row.id as string)) fail(rowLabel, "has a duplicate ID.");
      rowIds.add(row.id as string);
      enumeration(row.kind, ["heading", "line", "total"], `${rowLabel} kind`);
      optionalReference(row.valueId, `${rowLabel} valueId`);
      optionalReference(row.attributeId, `${rowLabel} attributeId`);
      optionalReference(row.previewId, `${rowLabel} previewId`);
      optionalReference(row.actionId, `${rowLabel} actionId`);
      if (
        row.kind === "heading" &&
        (row.valueId !== undefined ||
          row.attributeId !== undefined ||
          row.previewId !== undefined ||
          row.actionId !== undefined)
      ) {
        fail(rowLabel, "heading rows show only a label.");
      }
      if (row.valueId !== undefined && row.attributeId !== undefined) {
        fail(rowLabel, "cannot name both valueId and attributeId.");
      }
      if (row.valueId !== undefined) {
        const definition = derived.get(row.valueId as string);
        if (definition === undefined || definition.perSeat !== true) {
          fail(rowLabel, "valueId must name a per-seat derived value.");
        }
      }
      if (row.attributeId !== undefined && !attributes.has(row.attributeId as string)) {
        fail(rowLabel, "attributeId must name a seat attribute.");
      }
      if (row.previewId !== undefined) {
        const definition = derived.get(row.previewId as string);
        if (definition === undefined || definition.perSeat !== true) {
          fail(rowLabel, "previewId must name a per-seat derived value.");
        }
      }
      if (row.actionId !== undefined && !actions.has(row.actionId as string)) {
        fail(rowLabel, "actionId must name a core action.");
      }
    }
  }
}

const assetFreeProjects = new WeakMap<Project, Project>();

/** Keep picture data in the editor, never in a running game state. */
export function withoutAssets(project: Project): Project {
  if (project.assets === undefined) return project;
  const cached = assetFreeProjects.get(project);
  if (cached !== undefined) return cached;
  const next = { ...project };
  delete next.assets;
  assetFreeProjects.set(project, next);
  return next;
}

/** Validate optional presentation JSON without changing or normalizing it. */
export function validatePresentation(
  project: Project,
  allowMissingAssets = false,
  skipAssets = false,
): void {
  if (!skipAssets) validateAssets(project, allowMissingAssets);
  validateSheets(project);
  for (const definition of project.componentDefinitions) {
    if (definition.name !== undefined) nonEmpty(definition.name, `Component "${definition.id}" name`);
    for (const state of definition.states) {
      if (state.side !== undefined) {
        enumeration(
          state.side,
          ["front", "back"],
          `Component "${definition.id}" state "${state.id}" side`,
        );
      }
      if (state.look !== undefined) {
        enumeration(
          state.look,
          ["normal", "faded", "turned"],
          `Component "${definition.id}" state "${state.id}" look`,
        );
      }
    }
    for (const attribute of definition.attributes) audience(attribute.audience, `Attribute "${attribute.id}" audience`);
    if (definition.appearance?.kind === "card") {
      validateFaceStyle(definition.appearance.front, `Component "${definition.id}" front face`);
      validateFaceStyle(definition.appearance.back, `Component "${definition.id}" back face`);
    }
    validateToken(definition);
  }
  for (const attribute of project.attributes) audience(attribute.audience, `Attribute "${attribute.id}" audience`);
  for (const attribute of project.seatAttributes ?? []) audience(attribute.audience, `Attribute "${attribute.id}" audience`);
  for (const zone of project.zoneDefinitions) {
    const shown: unknown = zone.shownInPlay;
    if (shown !== undefined && shown !== true && shown !== false && shown !== "whenNotEmpty") {
      fail(`Zone "${zone.id}" shownInPlay`, 'must be a boolean or "whenNotEmpty".');
    }
    boolean(zone.stackEqual, `Zone "${zone.id}" stackEqual`);
    boolean(zone.topVisible, `Zone "${zone.id}" topVisible`);
    if (zone.topVisible === true && zone.type !== "stack") {
      fail(`Zone "${zone.id}" topVisible`, "requires a stack.");
    }
    if (zone.topVisible === true && zone.visibility === "public") {
      fail(`Zone "${zone.id}" topVisible`, "requires a non-public zone.");
    }
    validateOtherPlaces(zone);
    validateGridPresentation(zone);
  }
  for (const derived of project.derivedValues) {
    audience(derived.audience, `Derived value "${derived.id}" audience`);
    validateHighlight(project, derived);
    validatePins(project, derived);
  }
  for (const rule of [
    ...project.coreActions,
    ...project.standingRules,
    ...project.phases,
    ...project.derivedValues,
    ...project.effectTemplates,
  ]) {
    if (rule.reference !== undefined) nonEmpty(rule.reference, `Rule "${rule.id}" reference`);
  }
  if (project.scoring !== undefined) {
    boolean(project.scoring.showScores, `Scoring "${project.scoring.sourceId}" showScores`);
    boolean(project.scoring.shared, `Scoring "${project.scoring.sourceId}" shared`);
  }
  const attributes = cardAttributes(project);
  for (const layout of project.cardLayouts ?? []) {
    for (const region of layout.regions) validateRegionStyle(region, layout.id, attributes);
    validateValueStyles(layout, attributes);
  }
}
