import { Button } from "@mantine/core";
import { expect, it } from "vitest";
import { renderWithTheme } from "./render.js";

it("renders a Mantine Button inside the ThemeProvider", () => {
  const html = renderWithTheme(<Button>Save</Button>);
  expect(html).toContain("Save");
  expect(html).toContain("mantine-Button-root");
  expect(html).toContain('data-size="sm"');
  expect(html).toContain("--button-color:var(--on-accent)");
});
