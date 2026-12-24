import { useMemo, useState } from "react";
import { initializeGame } from "@web-bg/engine";
import type { Project } from "@web-bg/engine";
import { AppearanceEditor } from "./AppearanceEditor.js";
import { CardFaceEditor } from "./CardFaceEditor.js";
import { CardLayoutEditor } from "./CardLayoutEditor.js";
import { ComponentAttributesEditor } from "./ComponentAttributesEditor.js";
import { ComponentEditor } from "./ComponentEditor.js";
import { ComponentStatesEditor } from "./ComponentStatesEditor.js";
import { DieAppearanceEditor } from "./DieAppearanceEditor.js";
import { LayoutEditor } from "./LayoutEditor.js";
import PlayMode from "./PlayMode.js";
import { createDefaultProject, createDefaultSeats } from "./project.js";
import { undoPlayMove } from "./playSession.js";
import type { PlaySession } from "./playSession.js";
import { ProjectEditor } from "./ProjectEditor.js";
import TableCanvas from "./TableCanvas.js";
import { ZoneEditor } from "./ZoneEditor.js";

export type EditorMode = "design" | "play";
export type PanelSelection = "project" | "component" | "zone" | "gameLayout" | "cardLayout";

export function nextMode(mode: EditorMode): EditorMode {
  return mode === "design" ? "play" : "design";
}

export interface EditorSnapshot {
  project: Project;
  layoutId: string;
}

export function snapshotEditor(project: Project, layoutId: string): EditorSnapshot {
  return structuredClone({ project, layoutId });
}

export function undoEditorSnapshot(
  history: readonly EditorSnapshot[],
): { snapshot: EditorSnapshot; history: EditorSnapshot[] } | null {
  const snapshot = history[history.length - 1];
  if (snapshot === undefined) return null;
  return { snapshot: structuredClone(snapshot), history: structuredClone(history.slice(0, -1)) };
}

export function canUndoWorkspace(mode: EditorMode, historyLength: number, moveCount: number): boolean {
  return mode === "play" ? moveCount > 0 : historyLength > 0;
}

export default function EditorWorkspace({
  initialMode = "design",
  initialSelection = "component",
}: {
  initialMode?: EditorMode;
  initialSelection?: PanelSelection;
}) {
  const [project, setProject] = useState(createDefaultProject);
  const [seats] = useState(createDefaultSeats);
  const [layoutId, setLayoutId] = useState(() => project.layouts[0]?.id ?? "");
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [selection, setSelection] = useState<PanelSelection>(initialSelection);
  const [componentId, setComponentId] = useState(() => project.componentDefinitions[0]?.id ?? "");
  const [zoneId, setZoneId] = useState(() => project.zoneDefinitions[0]?.id ?? "");
  const [cardLayoutId, setCardLayoutId] = useState(() => project.cardLayouts?.[0]?.id ?? "");
  const [latestSession, setLatestSession] = useState<PlaySession>();
  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [resetVersion, setResetVersion] = useState(0);
  const component = project.componentDefinitions.find((item) => item.id === componentId);
  const canvasState = useMemo(
    () => initializeGame(project, layoutId, seats, 42).state,
    [project, layoutId, seats, resetVersion],
  );

  function changeProject(next: Project): void {
    setHistory((current) => [...current, snapshotEditor(project, layoutId)]);
    setProject(next);
    setLatestSession(undefined);
  }
  function changeLayout(next: string): void {
    if (next === layoutId) return;
    setHistory((current) => [...current, snapshotEditor(project, layoutId)]);
    setLayoutId(next);
    setLatestSession(undefined);
  }
  function selectGameLayout(next: string): void {
    changeLayout(next);
    setSelection("gameLayout");
  }
  function undo(): void {
    if (mode === "play") {
      if (latestSession === undefined || latestSession.moves.length === 0) return;
      setLatestSession(undoPlayMove(latestSession));
      setResetVersion((version) => version + 1);
      return;
    }
    const undone = undoEditorSnapshot(history);
    if (undone === null) return;
    setProject(undone.snapshot.project);
    setLayoutId(undone.snapshot.layoutId);
    setHistory(undone.history);
    setLatestSession(undefined);
    setResetVersion((version) => version + 1);
  }
  function reset(): void {
    setHistory([]);
    setLatestSession(undefined);
    setResetVersion((version) => version + 1);
  }

  const otherMode = nextMode(mode);
  const canUndo = canUndoWorkspace(mode, history.length, latestSession?.moves.length ?? 0);
  return (
    <div className="editor-shell">
      <header className="editor-topbar" aria-label="Editor top bar">
        <h1>{project.name}</h1>
        <p>Current mode: {mode}</p>
        <button type="button" onClick={() => setMode(nextMode(mode))}>Switch to {otherMode}</button>
        <label htmlFor="game-layout-selector">Game layout</label>
        <select id="game-layout-selector" value={layoutId} onChange={(event) => selectGameLayout(event.currentTarget.value)}>
          {project.layouts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button type="button" disabled={!canUndo} onClick={undo}>Undo</button>
        <button type="button" onClick={reset}>Reset</button>
      </header>
      {mode === "play" ? (
        <PlayMode
          key={resetVersion}
          project={project}
          layoutId={layoutId}
          seats={seats}
          seed={42}
          {...(latestSession === undefined ? {} : { initialSession: latestSession })}
          onSessionChange={setLatestSession}
        />
      ) : (
        <div className="design-workspace">
          <nav className="design-list" aria-label="Design items">
            <h2>Project items</h2>
            <button type="button" aria-pressed={selection === "project"} onClick={() => setSelection("project")}>Project</button>
            <h3>Components</h3>
            {project.componentDefinitions.map((item) => <button key={item.id} type="button" aria-pressed={selection === "component" && componentId === item.id} onClick={() => { setComponentId(item.id); setSelection("component"); }}>{item.id} ({item.type})</button>)}
            <h3>Zones</h3>
            {project.zoneDefinitions.map((item) => <button key={item.id} type="button" aria-pressed={selection === "zone" && zoneId === item.id} onClick={() => { setZoneId(item.id); setSelection("zone"); }}>{item.name}</button>)}
            <h3>Game layouts</h3>
            {project.layouts.map((item) => <button key={item.id} type="button" aria-pressed={selection === "gameLayout" && layoutId === item.id} onClick={() => selectGameLayout(item.id)}>{item.name}</button>)}
            <h3>Card layouts</h3>
            {project.cardLayouts?.map((item) => <button key={item.id} type="button" aria-pressed={selection === "cardLayout" && cardLayoutId === item.id} onClick={() => { setCardLayoutId(item.id); setSelection("cardLayout"); }}>{item.name}</button>)}
          </nav>
          <section className="design-canvas" aria-label="Design canvas"><TableCanvas state={canvasState} /></section>
          <aside className="design-properties" aria-label="Properties">
          {selection === "project" && <section>
            <h2>Project</h2>
            <ProjectEditor project={project} onChange={changeProject} />
          </section>}
          {selection === "component" && <section>
            <h2>Component</h2>
            <label htmlFor="component-selector">Component</label>
            <select id="component-selector" value={componentId} onChange={(event) => setComponentId(event.currentTarget.value)}>
              {project.componentDefinitions.map((item) => <option key={item.id} value={item.id}>{item.id} ({item.type})</option>)}
            </select>
            <ComponentEditor project={project} componentId={componentId} onChange={changeProject} />
            <ComponentStatesEditor project={project} componentId={componentId} onChange={changeProject} />
            <ComponentAttributesEditor project={project} componentId={componentId} onChange={changeProject} />
            {component?.type === "board" || component?.type === "token" ? (
              <AppearanceEditor project={project} componentId={componentId} onChange={changeProject} />
            ) : component?.type === "die" ? (
              <DieAppearanceEditor project={project} componentId={componentId} onChange={changeProject} />
            ) : component?.type === "card" ? (
              <>
                <CardFaceEditor project={project} componentId={componentId} side="front" onChange={changeProject} />
                <CardFaceEditor project={project} componentId={componentId} side="back" onChange={changeProject} />
              </>
            ) : null}
          </section>}
          {selection === "cardLayout" && <section>
            <h2>Card layout</h2>
            <label htmlFor="card-layout-selector">Card layout</label>
            <select id="card-layout-selector" value={cardLayoutId} onChange={(event) => setCardLayoutId(event.currentTarget.value)}>
              {project.cardLayouts?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <CardLayoutEditor project={project} layoutId={cardLayoutId} onChange={changeProject} />
          </section>}
          {selection === "zone" && <section>
            <h2>Zone</h2>
            <label htmlFor="zone-selector">Zone</label>
            <select id="zone-selector" value={zoneId} onChange={(event) => setZoneId(event.currentTarget.value)}>
              {project.zoneDefinitions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <ZoneEditor project={project} zoneId={zoneId} seats={seats} onChange={changeProject} />
          </section>}
          {selection === "gameLayout" && <section>
            <h2>Game layout</h2>
            <LayoutEditor
              project={project}
              layoutId={layoutId}
              seats={seats}
              onLayoutChange={changeLayout}
              onChange={changeProject}
            />
          </section>}
          </aside>
        </div>
      )}
    </div>
  );
}
