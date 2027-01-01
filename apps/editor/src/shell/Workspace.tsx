import { useCallback, useEffect, useRef, useState } from "react";
import {
  Accordion,
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  NumberInput,
  Text,
  TextInput,
  useComputedColorScheme,
} from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import type { Project } from "@web-bg/engine";
import {
  loadWorkspace,
  preserveBrokenWorkspace,
  restoreWorkspace,
  SAVED_PROJECT_NOTICE,
} from "../autosave.js";
import { AssetProvider } from "../AssetProvider.js";
import DesignScreen from "../design/DesignScreen.js";
import { projectSelection } from "../design/selection.js";
import type { Selection } from "../design/selection.js";
import PlayScreen from "../play/PlayScreen.js";
import { undoPlayMove, redoPlayMove } from "../playSession.js";
import type { PlaySession } from "../playSession.js";
import { samples } from "../samples/index.js";
import { templates } from "../templates/index.js";
import {
  canRedo as canRedoWorkspace,
  canUndo as canUndoWorkspace,
  changeLayout,
  changeSeatCount as changeSeatCountTransition,
  confirmSample,
  createWorkspaceState,
  createWorkspaceStateFromProject,
  exportProject,
  importProject,
  newGame,
  openProject,
  parseDealNumber,
  redoDesign,
  renameProject,
  requestSample as requestSampleTransition,
  cancelSample as cancelSampleTransition,
  restartDeal,
  seatCountOptions,
  setSession,
  startTemplate,
  undoDesign,
} from "../workspaceState.js";
import type { WorkspaceMode, WorkspaceState } from "../workspaceState.js";
import { DebugDrawer } from "./DebugDrawer.js";
import { NewProjectDialog } from "./NewProjectDialog.js";
import { TopBar } from "./TopBar.js";
import { useAutosave } from "./useAutosave.js";
import { installTestProjectHook } from "./testProjectHook.js";
import styles from "./Workspace.module.css";

export type EditorMode = WorkspaceMode;

type PanelSelection = "project" | "component" | "zone" | "gameLayout" | "cardLayout";

function designSelection(
  selection: PanelSelection | Selection,
  project: Project,
  layoutId: string,
): Selection {
  if (typeof selection !== "string") return selection;
  if (selection === "project") return projectSelection;
  if (selection === "component") {
    const id = project.componentDefinitions[0]?.id;
    return id === undefined ? projectSelection : { kind: "pieces", ids: [id] };
  }
  if (selection === "zone") {
    const id = project.zoneDefinitions[0]?.id;
    return id === undefined ? projectSelection : { kind: "zone", id };
  }
  if (selection === "gameLayout") {
    return project.layouts.some((layout) => layout.id === layoutId)
      ? { kind: "layout", id: layoutId }
      : projectSelection;
  }
  const id = project.cardLayouts?.[0]?.id;
  return id === undefined ? projectSelection : { kind: "cardFace", id };
}

export function nextMode(mode: EditorMode): EditorMode {
  return mode === "design" ? "play" : "design";
}

type PendingProject = { kind: "project"; project: Project; notices?: string[] };

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function downloadProject(project: Project): void {
  const blob = new Blob([exportProject(project)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${project.name}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function Workspace({
  initialMode = "design",
  initialSelection = "component",
  initialSampleId,
  initialProject,
}: {
  initialMode?: EditorMode;
  initialSelection?: PanelSelection | Selection;
  initialSampleId?: string;
  initialProject?: Project;
}) {
  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    initialProject === undefined
      ? createWorkspaceState(initialSampleId)
      : createWorkspaceStateFromProject(initialProject),
  );
  const projectRequestedRef = useRef(false);
  const firstVisitRef = useRef(false);
  const [ready, setReady] = useState(() => typeof window === "undefined");
  const computedColorScheme = useComputedColorScheme("light");
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [debugOpen, setDebugOpen] = useState(false);
  const [seeEverything, setSeeEverything] = useState(false);
  const [showTimingWindows, setShowTimingWindows] = useState(false);
  const [showHelperValues, setShowHelperValues] = useState(false);
  const [showInternalNames, setShowInternalNames] = useState(false);
  const [pendingProject, setPendingProject] = useState<PendingProject | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importTechnicalError, setImportTechnicalError] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameText, setRenameText] = useState(workspace.project.name);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [dealOpen, setDealOpen] = useState(false);
  const [dealText, setDealText] = useState("");
  const autosaveStatus = useAutosave(ready ? workspace : null, mode);

  useEffect(() => {
    let active = true;
    const fallback = (): void => {
      if (!active) return;
      setWorkspace((current) => ({
        ...current,
        loadError: SAVED_PROJECT_NOTICE,
      }));
      setReady(true);
    };
    const openSaved = async (): Promise<void> => {
      try {
        const saved = await loadWorkspace();
        if (!active) return;
        if (saved === null) {
          if (initialSampleId === undefined && !projectRequestedRef.current) {
            firstVisitRef.current = true;
          }
          setReady(true);
          return;
        }
        try {
          const restored = await restoreWorkspace(saved);
          setWorkspace(restored);
          setMode(saved.mode);
          setReady(true);
        } catch {
          await preserveBrokenWorkspace(saved);
          fallback();
        }
      } catch {
        fallback();
      }
    };
    void openSaved();
    return () => {
      active = false;
    };
  }, [initialSampleId]);

  const {
    project,
    layoutId,
    seats,
    sampleId,
    canvasState,
    startError,
    loadError,
    pendingSampleId,
    session,
    seed,
    resetVersion,
    loadVersion,
  } = workspace;
  const pendingSample = samples.find((sample) => sample.id === pendingSampleId);
  const mainError = startError ?? loadError;
  const discardOpen = pendingSampleId !== null || pendingProject !== null;
  const dealNumber = parseDealNumber(dealText);
  const dealError = "Use a whole number from 0 to 4294967295.";

  useEffect(() => {
    setSeeEverything(false);
  }, [loadVersion]);

  useEffect(() => {
    if (!ready || !firstVisitRef.current || projectRequestedRef.current) return;
    setNewProjectOpen(true);
  }, [ready, workspace.loadVersion]);

  useEffect(() => {
    if (!ready) return;
    return installTestProjectHook(async (next) => {
      projectRequestedRef.current = true;
      firstVisitRef.current = false;
      setNewProjectOpen(false);
      setWorkspace(await openProject(workspace, next, []));
    }, workspace.loadVersion);
  }, [ready, workspace]);

  const handleSessionChange = useCallback((next: PlaySession): void => {
    setWorkspace((current) => setSession(current, next));
  }, []);

  async function openLoadedProject(next: PendingProject): Promise<void> {
    projectRequestedRef.current = true;
    firstVisitRef.current = false;
    setPendingProject(null);
    setNewProjectOpen(false);
    setWorkspace(await openProject(workspace, next.project, next.notices));
  }

  function requestTemplate(id: string): void {
    const template = templates.find((candidate) => candidate.id === id);
    if (template === undefined) return;
    requestProject({ kind: "project", project: startTemplate(template.load()) });
  }

  function requestProject(next: PendingProject): void {
    setNewProjectOpen(false);
    if (workspace.edited) {
      setPendingProject(next);
      return;
    }
    void openLoadedProject(next);
  }

  function requestSample(id: string): void {
    projectRequestedRef.current = true;
    firstVisitRef.current = false;
    setNewProjectOpen(false);
    setWorkspace((current) => requestSampleTransition(current, id));
  }

  function cancelDiscard(): void {
    setPendingProject(null);
    setWorkspace((current) => cancelSampleTransition(current));
  }

  async function confirmDiscard(): Promise<void> {
    if (pendingSampleId !== null) {
      setWorkspace((current) => confirmSample(current));
      setPendingProject(null);
      return;
    }
    if (pendingProject !== null) await openLoadedProject(pendingProject);
  }

  async function importFile(file: File): Promise<void> {
    try {
      const result = await importProject(await file.text());
      if ("error" in result) {
        setImportError(result.error);
        setImportTechnicalError(result.technicalError ?? null);
        return;
      }
      setImportTechnicalError(null);
      requestProject({ kind: "project", project: result.project, notices: result.notices });
    } catch (cause) {
      setImportError(errorMessage(cause));
    }
  }

  function openRename(): void {
    setRenameText(project.name);
    setRenameError(null);
    setRenameOpen(true);
  }

  function submitRename(): void {
    const next = renameProject(workspace, renameText);
    if (next.startError !== null) {
      setRenameError(next.startError);
      return;
    }
    setWorkspace(next);
    setRenameOpen(false);
  }

  function undo(): void {
    if (mode === "play") {
      setWorkspace((current) => {
        if (current.session === null || current.session.moves.length === 0) return current;
        return setSession(current, undoPlayMove(current.session), true);
      });
      return;
    }
    setWorkspace((current) => undoDesign(current));
  }

  function redo(): void {
    if (mode === "play") {
      setWorkspace((current) => {
        if (current.session === null || current.session.undone.length === 0) return current;
        return setSession(current, redoPlayMove(current.session), true);
      });
      return;
    }
    setWorkspace((current) => redoDesign(current));
  }

  useHotkeys(
    [
      ["mod+z", undo],
      ["mod+shift+z", redo],
      ["mod+y", redo],
    ],
    mode === "design" ? [] : ["INPUT", "TEXTAREA", "SELECT"],
  );

  function startNewGame(): void {
    const nextSeed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    setWorkspace((current) => newGame(current, nextSeed));
  }

  function startDeal(): void {
    if (dealNumber === null) return;
    setWorkspace((current) => newGame(current, dealNumber));
    setDealOpen(false);
    setDealText("");
  }

  const debugDrawer = (controls: Parameters<typeof DebugDrawer>[0]["controls"]) => (
    <DebugDrawer
      opened={debugOpen}
      onClose={() => setDebugOpen(false)}
      seeEverything={seeEverything}
      onSeeEverythingChange={setSeeEverything}
      showTimingWindows={showTimingWindows}
      onShowTimingWindowsChange={setShowTimingWindows}
      showHelperValues={showHelperValues}
      onShowHelperValuesChange={setShowHelperValues}
      showInternalNames={showInternalNames}
      onShowInternalNamesChange={setShowInternalNames}
      seed={seed}
      controls={controls}
    />
  );

  if (!ready) return <div className={styles.workspace} aria-label="Loading workspace" />;

  return (
    <AssetProvider project={project}>
      <div className={`editor-shell ${styles.workspace}`}>
        <TopBar
          projectName={project.name}
          sampleId={sampleId}
          mode={mode}
          onModeChange={setMode}
          canUndo={canUndoWorkspace(workspace, mode)}
          canRedo={canRedoWorkspace(workspace, mode)}
          onUndo={undo}
          onRedo={redo}
          seatOptions={seatCountOptions(project)}
          seatCount={seats.length}
          onSeatCount={(count) =>
            setWorkspace((current) => changeSeatCountTransition(current, count))
          }
          onNewGame={startNewGame}
          gameEnded={session?.state.status === "ended"}
          onRestartDeal={() => setWorkspace((current) => restartDeal(current))}
          onStartDeal={() => {
            setDealText("");
            setDealOpen(true);
          }}
          seeEverything={seeEverything}
          onSeeEverythingOff={() => setSeeEverything(false)}
          onDebug={() => setDebugOpen(true)}
          onNewProject={() => setNewProjectOpen(true)}
          layouts={project.layouts}
          layoutId={layoutId}
          onLayoutChange={(next) => setWorkspace((current) => changeLayout(current, next))}
          onSample={requestSample}
          onImport={(file) => void importFile(file)}
          onExport={() => downloadProject(project)}
          onRename={openRename}
          saveStatus={autosaveStatus}
        />
        <main className={styles.main} id="design">
          {mainError !== null && (
            <Alert color="danger" className={styles.startAlert} role="alert">
              <Text>{mainError}</Text>
              <Anchor
                href="#design"
                onClick={(event) => {
                  event.preventDefault();
                  setMode("design");
                }}
              >
                Open Design
              </Anchor>
            </Alert>
          )}
          {mode === "design" ? (
            <DesignScreen
              state={workspace}
              onStateChange={setWorkspace}
              scheme={computedColorScheme}
              initialSelection={designSelection(initialSelection, project, layoutId)}
              initialSurface="table"
              loadVersion={loadVersion}
              resetVersion={resetVersion}
            />
          ) : (
            <div className={`play-workspace ${styles.playWorkspace}`}>
              {session === null ? (
                <Alert color="danger" role="alert">
                  No game is available.
                </Alert>
              ) : (
                <PlayScreen
                  key={`${sampleId ?? "imported"}:${resetVersion}:${canvasState.layoutId}`}
                  session={session}
                  onSessionChange={handleSessionChange}
                  onNewGame={startNewGame}
                  onRestartDeal={() => setWorkspace((current) => restartDeal(current))}
                  showInternalNames={debugOpen && showInternalNames}
                  showHelperValues={debugOpen && showHelperValues}
                  seeEverything={seeEverything}
                  renderDebugDrawer={debugDrawer}
                />
              )}
            </div>
          )}
        </main>
        {mode === "design" && debugDrawer(null)}

        <Modal opened={discardOpen} onClose={cancelDiscard} title="Discard your changes?" centered>
          <Text>Discard your changes to {project.name}?</Text>
          {pendingSample !== undefined && <Text size="sm">Opening {pendingSample.name}.</Text>}
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={() => downloadProject(project)}>
              Export
            </Button>
            <Button variant="subtle" onClick={cancelDiscard}>
              Keep editing
            </Button>
            <Button color="danger" onClick={confirmDiscard}>
              Discard and open
            </Button>
          </Group>
        </Modal>

        <NewProjectDialog
          opened={newProjectOpen}
          onClose={() => setNewProjectOpen(false)}
          onTemplate={requestTemplate}
          onSample={requestSample}
        />

        <Modal
          opened={renameOpen}
          onClose={() => setRenameOpen(false)}
          title="Rename project"
          centered
        >
          <TextInput
            label="Project name"
            value={renameText}
            error={renameError}
            onChange={(event) => setRenameText(event.currentTarget.value)}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitRename}>Rename</Button>
          </Group>
        </Modal>

        <Modal
          opened={dealOpen}
          onClose={() => setDealOpen(false)}
          title="Start from a deal number…"
          centered
        >
          <NumberInput
            label="Deal number"
            description={dealText !== "" && dealNumber === null ? null : dealError}
            error={dealText !== "" && dealNumber === null ? dealError : null}
            value={dealText}
            onChange={(value) => setDealText(String(value))}
            min={0}
            max={4294967295}
            allowDecimal={false}
            allowNegative={false}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={() => setDealOpen(false)}>
              Cancel
            </Button>
            <Button disabled={dealNumber === null} onClick={startDeal}>
              Start this deal
            </Button>
          </Group>
        </Modal>

        <Modal
          opened={importError !== null}
          onClose={() => {
            setImportError(null);
            setImportTechnicalError(null);
          }}
          title="Could not import project"
          centered
        >
          <Alert color="danger">{importError}</Alert>
          {importTechnicalError === null ? null : (
            <Accordion variant="separated" mt="md">
              <Accordion.Item value="technical">
                <Accordion.Control>Technical details</Accordion.Control>
                <Accordion.Panel>{importTechnicalError}</Accordion.Panel>
              </Accordion.Item>
            </Accordion>
          )}
          <Group justify="flex-end" mt="md">
            <Button
              onClick={() => {
                setImportError(null);
                setImportTechnicalError(null);
              }}
            >
              Close
            </Button>
          </Group>
        </Modal>
      </div>
    </AssetProvider>
  );
}
