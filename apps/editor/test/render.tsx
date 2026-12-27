import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider } from "../src/theme/ThemeProvider.js";

export function renderWithTheme(children: ReactNode): string {
  return renderToStaticMarkup(<ThemeProvider>{children}</ThemeProvider>);
}
