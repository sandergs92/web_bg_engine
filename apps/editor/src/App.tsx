import { useState } from "react";

export type EditorMode = "design" | "play";

export function nextMode(mode: EditorMode): EditorMode {
  return mode === "design" ? "play" : "design";
}

export default function App() {
  const [mode, setMode] = useState<EditorMode>("design");
  const otherMode = nextMode(mode);

  return (
    <main className="editor-shell">
      <h1>Untitled project</h1>
      <p>Current mode: {mode}</p>
      <button type="button" onClick={() => setMode(nextMode(mode))}>
        Switch to {otherMode}
      </button>
    </main>
  );
}
