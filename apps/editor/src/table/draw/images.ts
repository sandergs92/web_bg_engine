interface ImageEntry {
  image: HTMLImageElement;
  status: "loading" | "loaded" | "failed";
}

const entries = new Map<string, ImageEntry>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

/** Return a loaded image, or null while it is loading or after a failure. */
export function getImage(url: string): HTMLImageElement | null {
  if (typeof Image === "undefined" || url.length === 0) return null;
  const existing = entries.get(url);
  if (existing !== undefined) return existing.status === "loaded" ? existing.image : null;
  const image = new Image();
  const entry: ImageEntry = { image, status: "loading" };
  entries.set(url, entry);
  image.onload = () => {
    entry.status = image.naturalWidth > 0 ? "loaded" : "failed";
    if (entry.status === "loaded") notify();
  };
  image.onerror = () => {
    entry.status = "failed";
  };
  image.src = url;
  if (image.complete) {
    entry.status = image.naturalWidth > 0 ? "loaded" : "failed";
    if (entry.status === "loaded") notify();
  }
  return entry.status === "loaded" ? image : null;
}

/** Listen for successful image loads; failed images remain cached as null. */
export function onImageLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
