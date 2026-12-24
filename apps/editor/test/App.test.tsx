import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import App, { nextMode } from "../src/App.js";

describe("editor shell", () => {
  it("renders the default design mode", () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain("Untitled project");
    expect(html).toContain("Current mode: design");
    expect(html).toContain("Switch to play");
  });

  it("toggles between design and play modes", () => {
    expect(nextMode("design")).toBe("play");
    expect(nextMode("play")).toBe("design");
  });
});
