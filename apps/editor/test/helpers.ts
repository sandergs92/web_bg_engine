import type {
  AttributeDefinition,
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentAppearance,
  ComponentDefinition,
  ComponentStateDefinition,
  Project,
  SheetDefinition,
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
      states: piece.states.map((state) => ({ id: state.id, side: state.side })),
      appearance: appearanceSnapshot(piece.appearance),
    })),
    zones: project.zoneDefinitions.map((zone) => ({
      id: zone.id,
      shownInPlay: zone.shownInPlay,
    })),
    cardLayouts: project.cardLayouts?.map((face) => ({
      id: face.id,
      regions: face.regions.map((region) => ({ id: region.id, style: region.style })),
      valueStyles: face.valueStyles,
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
