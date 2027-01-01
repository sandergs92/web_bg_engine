import type { ComponentDefinition, Project, ProjectAsset } from "@web-bg/engine";

export interface PictureInput {
  name: string;
  data: string;
}

export interface PreparedProject {
  project: Project;
  notices: string[];
}

type PictureKind = "png" | "jpeg" | "webp" | "svg";

export const MAX_PICTURE_BYTES = 1024 * 1024;
export const MAX_PICTURE_DIMENSION = 2048;
export const MAX_FILE_BYTES = 30 * 1024 * 1024;

const MIME: Record<PictureKind, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};
function allowedDataUrl(data: string): boolean {
  if (typeof data !== "string") return false;
  const header = data.slice(0, 256);
  const comma = header.indexOf(",");
  if (comma < 0 || data.length <= comma + 1) return false;
  return /^data:image\/(?:png|jpeg|webp|svg\+xml)(?:;[^,]*)?$/i.test(header.slice(0, comma));
}

function hasBytes(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((value, index) => bytes[offset + index] === value);
}

function looksLikeSvg(bytes: Uint8Array): boolean {
  let text = new TextDecoder().decode(bytes).replace(/^\uFEFF/, "");
  for (let pass = 0; pass < 8; pass += 1) {
    const previous = text;
    text = text
      .replace(/^\s+/, "")
      .replace(/^<\?xml[\s\S]*?\?>/i, "")
      .replace(/^<!--[\s\S]*?-->/u, "")
      .replace(/^<!DOCTYPE[^>]*>/i, "");
    if (text === previous) break;
  }
  return /^<svg(?:\s|>)/i.test(text);
}

function pictureKind(bytes: Uint8Array): PictureKind | null {
  if (hasBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (hasBytes(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (hasBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && hasBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return "webp";
  }
  return looksLikeSvg(bytes) ? "svg" : null;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function dataUrl(kind: PictureKind, bytes: Uint8Array): string {
  return `data:${MIME[kind]};base64,${base64(bytes)}`;
}

function decodeDataUrl(data: string): { bytes: Uint8Array; kind: PictureKind } | null {
  if (!allowedDataUrl(data)) return null;
  const comma = data.slice(0, 256).indexOf(",");
  const header = data.slice("data:".length, comma);
  const parts = header.split(";");
  const mime = parts[0]?.toLowerCase();
  const kind = (Object.keys(MIME) as PictureKind[]).find((candidate) => MIME[candidate] === mime);
  if (kind === undefined) return null;
  const payload = data.slice(comma + 1);
  try {
    if (parts.slice(1).some((part) => part.toLowerCase() === "base64")) {
      const binary = atob(payload);
      return { bytes: Uint8Array.from(binary, (character) => character.charCodeAt(0)), kind };
    }
    return { bytes: new TextEncoder().encode(decodeURIComponent(payload)), kind };
  } catch {
    return null;
  }
}

function loadImage(data: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === "undefined") {
      reject(new Error("This picture could not be shown."));
      return;
    }
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("This picture could not be shown."));
    image.src = data;
  });
}

function outputName(name: string, kind: PictureKind): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${stem}.${kind === "jpeg" ? "jpg" : kind}`;
}

async function smallerPicture(
  file: File,
  image: HTMLImageElement,
  kind: PictureKind,
): Promise<PictureInput> {
  const naturalWidth = image.naturalWidth;
  const naturalHeight = image.naturalHeight;
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    throw new Error("This picture could not be shown.");
  }
  let scale = Math.min(
    1,
    MAX_PICTURE_DIMENSION / naturalWidth,
    MAX_PICTURE_DIMENSION / naturalHeight,
  );
  const outputKind: PictureKind = kind === "png" ? "webp" : kind === "svg" ? "png" : kind;
  const canvas = document.createElement("canvas");
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("This picture could not be made smaller.");
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    let data: string;
    try {
      data = canvas.toDataURL(MIME[outputKind], 0.85);
    } catch {
      throw new Error("This picture could not be made smaller.");
    }
    if (data.startsWith(`data:${MIME[outputKind]};base64,`) && data.length <= MAX_PICTURE_BYTES) {
      return { name: outputName(file.name, outputKind), data };
    }
    scale *= 0.5;
  }
  throw new Error("This picture could not be made smaller.");
}

/** Read a picture by its bytes, independently of its file name or MIME type. */
export async function readPicture(file: File): Promise<PictureInput> {
  if (file.size > MAX_FILE_BYTES) throw new Error("This picture is larger than 30 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error("This picture is larger than 30 MB.");
  const kind = pictureKind(bytes);
  if (kind === null) throw new Error("Choose a PNG, JPEG, WebP or SVG picture.");
  const data = dataUrl(kind, bytes);
  let image: HTMLImageElement;
  try {
    image = await loadImage(data);
  } catch {
    throw new Error("This picture could not be shown.");
  }
  if (
    bytes.byteLength <= MAX_PICTURE_BYTES &&
    image.naturalWidth <= MAX_PICTURE_DIMENSION &&
    image.naturalHeight <= MAX_PICTURE_DIMENSION
  ) {
    return { name: file.name, data };
  }
  return smallerPicture(file, image, kind);
}

function uniqueName(desired: string, used: ReadonlySet<string>): string {
  if (!used.has(desired)) return desired;
  const dot = desired.lastIndexOf(".");
  const stem = dot > 0 ? desired.slice(0, dot) : desired;
  const extension = dot > 0 ? desired.slice(dot) : "";
  let number = 2;
  while (used.has(`${stem} ${number}${extension}`)) number += 1;
  return `${stem} ${number}${extension}`;
}

export function uniquePictureName(project: Project, desired: string): string {
  return uniqueName(desired, new Set(project.assets?.map((asset) => asset.name) ?? []));
}

function renameDuplicatePictures(project: Project): Project {
  if (project.assets === undefined) return project;
  const used = new Set<string>();
  const assets = project.assets.map((asset) => {
    if (typeof asset.name !== "string") return asset;
    const name = uniqueName(asset.name, used);
    used.add(name);
    return { ...asset, name };
  });
  return { ...project, assets };
}

export function addAsset(project: Project, asset: ProjectAsset): Project {
  if (project.assets?.some((candidate) => candidate.id === asset.id) === true) {
    throw new Error("That picture is already in the project.");
  }
  const name = uniquePictureName(project, asset.name);
  return { ...project, assets: [...(project.assets ?? []), { ...asset, name }] };
}

function eachAssetReference(
  project: Project,
  use: (reference: string) => void,
): void {
  function reference(image: string | null | undefined): void {
    if (typeof image === "string" && image.startsWith("asset:")) use(image);
  }
  for (const definition of project.componentDefinitions) {
    if (Array.isArray(definition.icons)) {
      for (const icon of definition.icons) reference(icon.picture);
    }
    const appearance = definition.appearance;
    if (appearance?.kind === "board") reference(appearance.image);
    if (appearance?.kind === "card") {
      reference(appearance.front.image);
      reference(appearance.back.image);
    }
  }
  for (const derived of project.derivedValues) {
    if (!Array.isArray(derived.pins)) continue;
    for (const pin of derived.pins) reference(pin.icon);
  }
  for (const layout of project.cardLayouts ?? []) {
    const styles = layout.valueStyles;
    if (typeof styles !== "object" || styles === null || Array.isArray(styles)) continue;
    for (const byValue of Object.values(styles)) {
      if (typeof byValue !== "object" || byValue === null || Array.isArray(byValue)) continue;
      for (const style of Object.values(byValue)) reference(style.symbol);
    }
  }
}

function usedAssetIds(project: Project): Set<string> {
  const used = new Set<string>();
  eachAssetReference(project, (reference) => used.add(reference.slice("asset:".length)));
  return used;
}

/** Number of image and symbol fields which use one project picture. */
export function assetUseCount(project: Project, id: string): number {
  let count = 0;
  eachAssetReference(project, (reference) => {
    if (reference === `asset:${id}`) count += 1;
  });
  return count;
}

export function renameAsset(project: Project, id: string, name: string): Project {
  const asset = project.assets?.find((candidate) => candidate.id === id);
  if (asset === undefined) throw new Error("Choose a picture to rename.");
  if (name.trim().length === 0) throw new Error("The picture name cannot be empty.");
  const others = new Set(
    (project.assets ?? [])
      .filter((candidate) => candidate.id !== id)
      .map((candidate) => candidate.name),
  );
  const renamed = uniqueName(name, others);
  return {
    ...project,
    assets: (project.assets ?? []).map((candidate) =>
      candidate.id === id ? { ...candidate, name: renamed } : candidate,
    ),
  };
}

export function setAssetOneColour(project: Project, id: string, oneColour: boolean): Project {
  return {
    ...project,
    assets: (project.assets ?? []).map((asset) =>
      asset.id === id ? { ...asset, oneColour } : asset,
    ),
  };
}

export function deleteAsset(project: Project, id: string): Project {
  const count = assetUseCount(project, id);
  if (count > 0) {
    const locations = count === 1 ? "location" : "locations";
    throw new Error(`This picture is used by ${count} ${locations}. Remove those uses first.`);
  }
  const assets = (project.assets ?? []).filter((asset) => asset.id !== id);
  const next = { ...project };
  if (assets.length === 0) delete next.assets;
  else next.assets = assets;
  return next;
}

/** Remove pictures which no image or symbol references. */
export function removeUnusedAssets(project: Project): Project {
  if (project.assets === undefined) return project;
  const used = usedAssetIds(project);
  const assets = project.assets.filter((asset) => used.has(asset.id));
  const next = { ...project };
  if (assets.length === 0) delete next.assets;
  else next.assets = assets;
  return next;
}

/** The only sources which may be assigned to an image element or canvas. */
export function assetSource(project: Project | null, image: string): string {
  if (typeof image !== "string") return "";
  if (image.startsWith("asset:")) {
    if (project === null) return "";
    const id = image.slice("asset:".length);
    return project.assets?.find((asset) => asset.id === id)?.data ?? "";
  }
  return allowedDataUrl(image) ? image : "";
}

function imageReferences(project: Project): string[] {
  const images: string[] = [];
  for (const definition of project.componentDefinitions) {
    const appearance = definition.appearance;
    if (appearance?.kind === "board") images.push(appearance.image);
    if (appearance?.kind === "card")
      images.push(appearance.front.image ?? "", appearance.back.image ?? "");
  }
  return images;
}

export function pictureLinkNotice(project: Project): string | null {
  const count = imageReferences(project).filter(
    (image) =>
      typeof image === "string" &&
      image !== "" &&
      !image.startsWith("asset:") &&
      !allowedDataUrl(image),
  ).length;
  if (count === 0) return null;
  if (count === 1) return "1 picture is a link and is not loaded. Import it as a file.";
  return `${count} pictures are links and are not loaded. Import them as files.`;
}

async function validateProjectPicture(asset: ProjectAsset): Promise<boolean> {
  if (
    typeof asset.id !== "string" ||
    typeof asset.name !== "string" ||
    typeof asset.data !== "string"
  ) {
    return false;
  }
  const decoded = decodeDataUrl(asset.data);
  if (decoded === null || decoded.bytes.byteLength > MAX_PICTURE_BYTES) return false;
  if (pictureKind(decoded.bytes) !== decoded.kind) return false;
  let image: HTMLImageElement;
  try {
    image = await loadImage(asset.data);
  } catch {
    return false;
  }
  return (
    image.naturalWidth > 0 &&
    image.naturalHeight > 0 &&
    image.naturalWidth <= MAX_PICTURE_DIMENSION &&
    image.naturalHeight <= MAX_PICTURE_DIMENSION
  );
}

type PictureSide = "board" | "front" | "back";

function fieldKey(definition: ComponentDefinition, side: PictureSide): string {
  return `${definition.id}:${side}`;
}

function fieldName(definition: ComponentDefinition, side: PictureSide): string {
  const name = definition.name ?? (definition.type === "board" ? "Board" : "Card");
  return side === "board" ? `${name} picture` : `${name} ${side} picture`;
}

function clearRemovedReferences(
  project: Project,
  removed: ReadonlySet<string>,
  invalidFields: ReadonlySet<string>,
): Project {
  function clear(image: string | null, key: string): string | null {
    if (invalidFields.has(key)) return null;
    if (image?.startsWith("asset:") && removed.has(image.slice("asset:".length))) return null;
    return image;
  }
  function missing(reference: string | null | undefined): boolean {
    return typeof reference === "string" &&
      reference.startsWith("asset:") &&
      removed.has(reference.slice("asset:".length));
  }
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((definition) => {
      if (!Array.isArray(definition.icons)) return definition;
      let iconsChanged = false;
      const icons = definition.icons.map((icon) => {
        if (!missing(icon.picture)) return icon;
        iconsChanged = true;
        const next = { ...icon };
        delete next.picture;
        return next;
      });
      const appearance = definition.appearance;
      let nextAppearance = appearance;
      if (appearance?.kind === "board") {
        const image = clear(appearance.image, fieldKey(definition, "board"));
        if (image === null) nextAppearance = { ...appearance, image: "" };
      } else if (appearance?.kind === "card") {
        const front = clear(appearance.front.image, fieldKey(definition, "front"));
        const back = clear(appearance.back.image, fieldKey(definition, "back"));
        if (front !== appearance.front.image || back !== appearance.back.image) {
          nextAppearance = {
            ...appearance,
            front: {
              ...appearance.front,
              image: front,
              icons: appearance.front.icons,
            },
            back: {
              ...appearance.back,
              image: back,
              icons: appearance.back.icons,
            },
          };
        }
      }
      if (!iconsChanged && nextAppearance === appearance) {
        return definition;
      }
      return {
        ...definition,
        icons,
        ...(nextAppearance === undefined ? {} : { appearance: nextAppearance }),
      };
    }),
    ...(project.cardLayouts === undefined
      ? {}
      : {
          cardLayouts: project.cardLayouts.map((layout) => {
            if (
              typeof layout.valueStyles !== "object" ||
              layout.valueStyles === null ||
              Array.isArray(layout.valueStyles)
            ) {
              return layout;
            }
            let changed = false;
            const valueStyles: NonNullable<typeof layout.valueStyles> = {};
            for (const [attribute, byValue] of Object.entries(layout.valueStyles)) {
              if (typeof byValue !== "object" || byValue === null || Array.isArray(byValue)) {
                continue;
              }
              const nextValues: NonNullable<typeof layout.valueStyles>[string] = {};
              for (const [value, style] of Object.entries(byValue)) {
                if (!missing(style.symbol)) {
                  nextValues[value] = style;
                  continue;
                }
                changed = true;
                const nextStyle = { ...style };
                delete nextStyle.symbol;
                if (Object.keys(nextStyle).length > 0) nextValues[value] = nextStyle;
              }
              if (Object.keys(nextValues).length > 0) valueStyles[attribute] = nextValues;
            }
            if (!changed) return layout;
            const next = { ...layout };
            if (Object.keys(valueStyles).length === 0) delete next.valueStyles;
            else next.valueStyles = valueStyles;
            return next;
          }),
        }),
    derivedValues: project.derivedValues.map((derived) => {
      if (!Array.isArray(derived.pins)) return derived;
      let changed = false;
      const pins = derived.pins.map((pin) => {
        if (!missing(pin.icon)) return pin;
        changed = true;
        const next = { ...pin };
        delete next.icon;
        return next;
      });
      return changed ? { ...derived, pins } : derived;
    }),
  };
}

/** Validate and normalize pictures without refusing the rest of the project. */
export async function prepareProject(project: Project): Promise<PreparedProject> {
  const renamed = renameDuplicatePictures(project);
  const originalAssets = renamed.assets ?? [];
  const kept: ProjectAsset[] = [];
  const removed = new Set<string>();
  const invalidFields = new Set<string>();
  const notices: string[] = [];
  const checks = new Map<string, Promise<boolean>>();
  for (const asset of originalAssets) {
    if (await validateProjectPicture(asset)) {
      kept.push(asset);
    } else {
      removed.add(asset.id);
      notices.push(`“${asset.name}” could not be shown and was left out.`);
    }
  }
  function check(data: string): Promise<boolean> {
    const existing = checks.get(data);
    if (existing !== undefined) return existing;
    const pending = validateProjectPicture({ id: "field", name: "Picture", data });
    checks.set(data, pending);
    return pending;
  }
  for (const definition of renamed.componentDefinitions) {
    const appearance = definition.appearance;
    const fields: { side: PictureSide; image: string }[] = [];
    if (appearance?.kind === "board") fields.push({ side: "board", image: appearance.image });
    if (appearance?.kind === "card") {
      fields.push(
        { side: "front", image: appearance.front.image ?? "" },
        { side: "back", image: appearance.back.image ?? "" },
      );
    }
    for (const field of fields) {
      const key = fieldKey(definition, field.side);
      if (typeof field.image !== "string") {
        invalidFields.add(key);
        notices.push(`“${fieldName(definition, field.side)}” could not be shown and was left out.`);
        continue;
      }
      if (field.image.startsWith("asset:")) {
        const id = field.image.slice("asset:".length);
        if (!originalAssets.some((asset) => asset.id === id)) {
          invalidFields.add(key);
          notices.push(
            `“${fieldName(definition, field.side)}” could not be shown and was left out.`,
          );
        }
      } else if (allowedDataUrl(field.image) && !(await check(field.image))) {
        invalidFields.add(key);
        notices.push(`“${fieldName(definition, field.side)}” could not be shown and was left out.`);
      }
    }
  }
  let symbolNotice = false;
  function missingSymbol(reference: string | null | undefined): boolean {
    if (typeof reference !== "string" || !reference.startsWith("asset:")) return false;
    const id = reference.slice("asset:".length);
    if (originalAssets.some((asset) => asset.id === id)) return false;
    removed.add(id);
    if (!symbolNotice) {
      notices.push("A symbol picture could not be shown and was left out.");
      symbolNotice = true;
    }
    return true;
  }
  for (const definition of renamed.componentDefinitions) {
    if (Array.isArray(definition.icons)) {
      for (const icon of definition.icons) missingSymbol(icon.picture);
    }
  }
  for (const derived of renamed.derivedValues) {
    if (!Array.isArray(derived.pins)) continue;
    for (const pin of derived.pins) missingSymbol(pin.icon);
  }
  for (const layout of renamed.cardLayouts ?? []) {
    const styles = layout.valueStyles;
    if (typeof styles !== "object" || styles === null || Array.isArray(styles)) continue;
    for (const byValue of Object.values(styles)) {
      if (typeof byValue !== "object" || byValue === null || Array.isArray(byValue)) continue;
      for (const style of Object.values(byValue)) missingSymbol(style.symbol);
    }
  }
  let next: Project = renamed.assets === undefined ? { ...renamed } : { ...renamed, assets: kept };
  if (removed.size > 0 || invalidFields.size > 0) {
    next = clearRemovedReferences(next, removed, invalidFields);
  }
  if (originalAssets.length > 0 && kept.length === 0) delete next.assets;
  const linkNotice = pictureLinkNotice(next);
  if (linkNotice !== null) notices.push(linkNotice);
  return { project: next, notices };
}
