import type { CardSide, ComponentDefinition, JsonValue, Project } from "@web-bg/engine";

import { drawCard } from "../table/draw/card.js";
import { getAssetSource, getImage, setAssetSource } from "../table/draw/images.js";
import { drawSymbol } from "../table/draw/symbols.js";
import { tablePalette } from "../theme/palette.js";

export interface TestCardInput {
  definition: ComponentDefinition;
  attributes: Record<string, JsonValue>;
  project: Project;
  side: CardSide;
  width: number;
  height: number;
  look?: "faded";
  scheme?: "light" | "dark";
}

export interface TestCardResult {
  data: string;
  images: { box: { x: number; y: number; width: number; height: number }; canvas: boolean }[];
}

declare global {
  interface Window {
    /** Development-only project loader used by browser fixtures. */
    __openTestProject?: (project: Project) => Promise<void>;
    /** How many projects this page has opened; a test waits for the next one. */
    __loadVersion?: number;
    /** Draw a built-in symbol at 256 by 256 pixels for browser fixtures. */
    __drawSymbol?: (name: string) => string;
    /** Draw a card with the table renderer and report its picture boxes. */
    __drawCard?: (input: TestCardInput) => Promise<TestCardResult>;
  }
}

function symbolPicture(name: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("Could not create a symbol canvas.");
  context.clearRect(0, 0, 256, 256);
  // Magenta makes a skipped or incorrect tint visible in the browser proof.
  drawSymbol(context, name, { x: 0, y: 0, width: 256, height: 256 }, "#FF00FF");
  return canvas.toDataURL("image/png");
}

async function loadProjectImages(project: Project): Promise<void> {
  await Promise.all(
    (project.assets ?? []).map(async (asset) => {
      const reference = `asset:${asset.id}`;
      const end = Date.now() + 2000;
      while (getImage(reference) === null && Date.now() < end) {
        await new Promise((resolve) => window.setTimeout(resolve, 10));
      }
    }),
  );
}

async function cardPicture(input: TestCardInput): Promise<TestCardResult> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(input.width));
  canvas.height = Math.max(1, Math.ceil(input.height));
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("Could not create a card canvas.");
  const images: TestCardResult["images"] = [];
  const drawImage = context.drawImage.bind(context) as (...args: unknown[]) => void;
  context.drawImage = ((...args: unknown[]) => {
    const [image, x, y, width, height] = args;
    if (
      args.length === 5 &&
      typeof x === "number" &&
      typeof y === "number" &&
      typeof width === "number" &&
      typeof height === "number"
    ) {
      images.push({
        box: { x, y, width, height },
        canvas: image instanceof HTMLCanvasElement,
      });
    }
    drawImage(...args);
  }) as typeof context.drawImage;
  const previous = getAssetSource();
  setAssetSource(input.project);
  try {
    await loadProjectImages(input.project);
    drawCard(context, {
      definition: input.definition,
      attributes: input.attributes,
      project: input.project,
      side: input.side,
      box: { x: 0, y: 0, width: canvas.width, height: canvas.height },
      palette: tablePalette(input.scheme ?? "light"),
      ...(input.look === undefined ? {} : { look: input.look }),
    });
    return { data: canvas.toDataURL("image/png"), images };
  } finally {
    context.drawImage = drawImage;
    setAssetSource(previous);
  }
}

/** Install fixture hooks only in development; production never receives them. */
export function installTestProjectHook(
  open: (project: Project) => Promise<void>,
  loadVersion: number,
): () => void {
  if (!import.meta.env.DEV || typeof window === "undefined") return () => undefined;
  const hook = (project: Project): Promise<void> => open(project);
  window.__openTestProject = hook;
  window.__loadVersion = loadVersion;
  window.__drawSymbol = symbolPicture;
  window.__drawCard = cardPicture;
  return () => {
    if (window.__openTestProject === hook) delete window.__openTestProject;
    if (window.__drawSymbol === symbolPicture) delete window.__drawSymbol;
    if (window.__drawCard === cardPicture) delete window.__drawCard;
  };
}
