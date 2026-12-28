/// <reference types="vite/client" />
import { createRoot } from "react-dom/client";
import { setImmutabilityGuard } from "@web-bg/engine";
import "@fontsource-variable/inter";
import App from "./App";
import { ThemeProvider } from "./theme/ThemeProvider.js";
import "./styles.css";
import "./theme/base.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Editor root element not found");
}

if (import.meta.env.DEV) setImmutabilityGuard(true);

createRoot(root).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>,
);
