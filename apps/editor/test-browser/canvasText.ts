import type { Page } from "@playwright/test";

declare global {
  interface Window {
    __canvasTexts?: string[];
  }
}

/** Record every string drawn on a canvas before the application starts. */
export async function installCanvasTextRecorder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window.__canvasTexts !== undefined) return;
    window.__canvasTexts = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (
      this: CanvasRenderingContext2D,
      text: string,
      x: number,
      y: number,
      maxWidth?: number,
    ): void {
      window.__canvasTexts?.push(String(text));
      original.call(this, text, x, y, maxWidth);
    };
  });
}

export async function canvasTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__canvasTexts ?? []);
}

export async function clearCanvasTexts(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__canvasTexts = [];
  });
}
