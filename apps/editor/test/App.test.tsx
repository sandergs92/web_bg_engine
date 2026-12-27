import type { ReactNode } from "react";
import { renderWithTheme } from "./render.js";

function renderToStaticMarkup(children: ReactNode): string {
  return renderWithTheme(children);
}
import { describe, expect, it } from "vitest";

import App, { nextMode } from "../src/App.js";

describe("editor shell", () => {
  it("renders the default design mode", () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain("Untitled project");
    expect(html).toContain("Design or Play");
    expect(html).toContain("Design items");
  });

  it("toggles between design and play modes", () => {
    expect(nextMode("design")).toBe("play");
    expect(nextMode("play")).toBe("design");
  });
});
