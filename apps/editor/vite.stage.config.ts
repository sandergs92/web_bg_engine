import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/**
 * The page that shows only the table, for the browser tests. It is built on its
 * own: one build for both pages would change the order of the style sheets, and
 * with it the look of the editor.
 */
export default defineConfig({
  build: {
    outDir: "dist-test",
    emptyOutDir: false,
    rollupOptions: { input: fileURLToPath(new URL("./dev/stage.html", import.meta.url)) },
  },
});
