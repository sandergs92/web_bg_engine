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
import type { PlaySession } from "./playSession.js";
import { ProjectEditor } from "./ProjectEditor.js";
import TableCanvas from "./TableCanvas.js";
import { ZoneEditor } from "./ZoneEditor.js";

export type EditorMode = "design" | "play";

export function nextMode(mode: EditorMode): EditorMode {
  return mode === "design" ? "play" : "design";
}

export default function EditorWorkspace({ initialMode = "design" }: { initialMode?: EditorMode }) {
  const [project, setProject] = useState(createDefaultProject);
  const [seats] = useState(createDefaultSeats);
  const [layoutId, setLayoutId] = useState(() => project.layouts[0]?.id ?? "");
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [componentId, setComponentId] = useState(() => project.componentDefinitions[0]?.id ?? "");
  const [zoneId, setZoneId] = useState(() => project.zoneDefinitions[0]?.id ?? "");
  const [cardLayoutId, setCardLayoutId] = useState(() => project.cardLayouts?.[0]?.id ?? "");
  const [latestSession, setLatestSession] = useState<PlaySession>();
  const component = project.componentDefinitions.find((item) => item.id === componentId);
  const canvasState = useMemo(
    () => initializeGame(project, layoutId, seats, 42).state,
    [project, layoutId, seats],
  );

  function changeProject(next: Project): void {
    setProject(next);
    setLatestSession(undefined);
  }
  function changeLayout(next: string): void {
    setLayoutId(next);
    setLatestSession(undefined);
  }

  const otherMode = nextMode(mode);
  return (
    <div className="editor-shell">
      <h1>{project.name}</h1>
      <p>Current mode: {mode}</p>
      <button type="button" onClick={() => setMode(nextMode(mode))}>Switch to {otherMode}</button>
      {mode === "play" ? (
        <PlayMode
          project={project}
          layoutId={layoutId}
          seats={seats}
          seed={42}
          {...(latestSession === undefined ? {} : { initialSession: latestSession })}
          onSessionChange={setLatestSession}
        />
      ) : (
        <>
          <section>
            <h2>Project</h2>
            <ProjectEditor project={project} onChange={changeProject} />
          </section>
          <section>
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
          </section>
          <section>
            <h2>Card layout</h2>
            <label htmlFor="card-layout-selector">Card layout</label>
            <select id="card-layout-selector" value={cardLayoutId} onChange={(event) => setCardLayoutId(event.currentTarget.value)}>
              {project.cardLayouts?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <CardLayoutEditor project={project} layoutId={cardLayoutId} onChange={changeProject} />
          </section>
          <section>
            <h2>Zone</h2>
            <label htmlFor="zone-selector">Zone</label>
            <select id="zone-selector" value={zoneId} onChange={(event) => setZoneId(event.currentTarget.value)}>
              {project.zoneDefinitions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <ZoneEditor project={project} zoneId={zoneId} seats={seats} onChange={changeProject} />
          </section>
          <section>
            <h2>Game layout</h2>
            <label htmlFor="game-layout-selector">Game layout</label>
            <select id="game-layout-selector" value={layoutId} onChange={(event) => changeLayout(event.currentTarget.value)}>
              {project.layouts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <LayoutEditor
              project={project}
              layoutId={layoutId}
              seats={seats}
              onLayoutChange={changeLayout}
              onChange={changeProject}
            />
          </section>
          <TableCanvas state={canvasState} />
        </>
      )}
    </div>
  );
}
