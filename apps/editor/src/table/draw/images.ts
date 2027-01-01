import type { Project, ProjectAsset } from "@web-bg/engine";

import { assetSource } from "../../assets.js";

interface ImageEntry {
  image: HTMLImageElement;
  status: "loading" | "loaded" | "failed";
}

const entries = new Map<string, ImageEntry>();
const listeners = new Set<() => void>();
let currentProject: Project | null = null;

/** The provider owns the editor project; game states only retain asset references. */
export function setAssetSource(project: Project | null): void {
  currentProject = project;
}

export function getAssetSource(): Project | null {
  return currentProject;
}

function resolvedSource(url: string): string {
  return assetSource(currentProject, url);
}

/** The asset metadata belonging to an asset reference, if it is available. */
export function getAsset(url: string): ProjectAsset | null {
  if (!url.startsWith("asset:") || currentProject === null) return null;
  const id = url.slice("asset:".length);
  return currentProject.assets?.find((asset) => asset.id === id) ?? null;
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

/** Return a loaded image, or null while it is loading or after a failure. */
export function getImage(url: string): HTMLImageElement | null {
  const source = resolvedSource(url);
  if (typeof Image === "undefined" || source.length === 0) return null;
  const existing = entries.get(source);
  if (existing !== undefined) return existing.status === "loaded" ? existing.image : null;
  const image = new Image();
  const entry: ImageEntry = { image, status: "loading" };
  entries.set(source, entry);
  image.onload = () => {
    entry.status = image.naturalWidth > 0 ? "loaded" : "failed";
    if (entry.status === "loaded") notify();
  };
  image.onerror = () => {
    entry.status = "failed";
    notify();
  };
  image.src = source;
  if (image.complete) {
    entry.status = image.naturalWidth > 0 ? "loaded" : "failed";
    if (entry.status === "loaded") notify();
  }
  return entry.status === "loaded" ? image : null;
}

/** Fill a rectangle without distortion, cropping the image evenly at its edges. */
export function drawImageCover(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  box: { x: number; y: number; width: number; height: number },
): void {
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  if (imageWidth <= 0 || imageHeight <= 0 || box.width <= 0 || box.height <= 0) return;
  const imageRatio = imageWidth / imageHeight;
  const boxRatio = box.width / box.height;
  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = imageWidth;
  let sourceHeight = imageHeight;
  if (imageRatio > boxRatio) {
    sourceWidth = imageHeight * boxRatio;
    sourceX = (imageWidth - sourceWidth) / 2;
  } else {
    sourceHeight = imageWidth / boxRatio;
    sourceY = (imageHeight - sourceHeight) / 2;
  }
  context.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    box.x,
    box.y,
    box.width,
    box.height,
  );
}

/** Listen for successful image loads; failed images remain cached as null. */
export function onImageLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
