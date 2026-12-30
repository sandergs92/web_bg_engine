import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CardSide, EntityId, SeatId } from "@web-bg/engine";
import { ActionIcon, Button, Group, Modal, Tabs, Text } from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import { IconChevronsRight, IconLayoutGrid, IconLayoutSidebarRight } from "@tabler/icons-react";

import { changeLayout } from "../workspaceState.js";
import type { WorkspaceState } from "../workspaceState.js";
import type { Camera } from "../table/camera.js";
import type { TableTool } from "./table/tools.js";
import type { Scheme } from "../theme/tokens.js";
import { DesignContext } from "./context.js";
import type { DesignContextValue } from "./context.js";
import { applyEdit, endEditGroup } from "./edit.js";
import { layoutHasZone } from "./edits/index.js";
import type { Edit } from "./edit.js";
import { InspectorName } from "./inspectors/InspectorName.js";
import { CardFaceIcon, LayoutIcon, PiecesIcon, SheetIcon, pieceIcons, zoneIcons } from "./icons.js";
import { DesignTree } from "./tree/DesignTree.js";
import {
  deleteSelection,
  duplicateSelection,
  selectionName,
  selectionUsedBy,
} from "./tree/actions.js";
import {
  projectSelection,
  sameSelection,
  selectionAfterDelete,
  toggle,
  validSelection,
} from "./selection.js";
import type { Selection } from "./selection.js";
import { surfaceByKind, surfaceForSelection, surfaces } from "./surfaces.js";
import styles from "./DesignScreen.module.css";

export interface DesignScreenProps {
  state: WorkspaceState;
  onStateChange: (state: WorkspaceState) => void;
  scheme?: Scheme;
  initialSelection?: Selection;
  initialSurface?: string;
  loadVersion?: number;
  resetVersion?: number;
}

interface PendingDelete {
  selection: Selection;
  name: string;
  uses: string[];
}

function SelectionIcon({
  selection,
  project,
}: {
  selection: Selection;
  project: WorkspaceState["project"];
}) {
  let Icon = PiecesIcon;
  if (selection.kind === "zone") {
    const zone = project.zoneDefinitions.find((candidate) => candidate.id === selection.id);
    if (zone !== undefined) Icon = zoneIcons[zone.type];
  }
  if (selection.kind === "layout") Icon = LayoutIcon;
  if (selection.kind === "sheet" || selection.kind === "sheetRow") Icon = SheetIcon;
  if (selection.kind === "cardFace" || selection.kind === "region") Icon = CardFaceIcon;
  let pieceId: string | undefined;
  if (selection.kind === "pieces") pieceId = selection.ids[0];
  if (selection.kind === "placed") {
    pieceId = project.layouts
      .flatMap((layout) => layout.components)
      .find((piece) => piece.id === selection.id)?.definitionId;
  }
  const type = project.componentDefinitions.find((piece) => piece.id === pieceId)?.type;
  if (type !== undefined) Icon = pieceIcons[type];
  if (selection.kind === "project") Icon = IconLayoutGrid;
  return <Icon size={18} />;
}

export default function DesignScreen({
  state,
  onStateChange,
  scheme = "light",
  initialSelection = projectSelection,
  initialSurface,
  loadVersion = 0,
}: DesignScreenProps) {
  const project = state.project;
  const narrow = useMediaQuery("(max-width: 1199px)");
  const [selection, setSelection] = useState<Selection>(() =>
    validSelection(project, initialSelection),
  );
  const [tableSeat, setTableSeat] = useState<SeatId>(() => state.seats[0]?.id ?? "s1");
  const [tableTool, setTableTool] = useState<TableTool>("select");
  const [cardSide, setCardSide] = useState<CardSide>("front");
  const [hoveredRegion, setHoveredRegion] = useState<DesignContextValue["hoveredRegion"]>(null);
  const [surface, setSurface] = useState(
    () =>
      initialSurface ??
      surfaceForSelection(validSelection(project, initialSelection), "table") ??
      "table",
  );
  const [lastSelections, setLastSelections] = useState<Record<string, Selection>>({});
  const [cameras, setCameras] = useState<Record<string, Camera | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [cellEditZoneId, setCellEditZoneId] = useState<EntityId | null>(null);
  const [treeCollapsed, setTreeCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const previousLayoutRef = useRef(state.layoutId);
  const commitState = useCallback(
    (next: WorkspaceState): void => {
      stateRef.current = next;
      onStateChange(next);
    },
    [onStateChange],
  );

  const treeHidden = narrow ? !treeOpen : treeCollapsed;
  const inspectorHidden = narrow ? !inspectorOpen : inspectorCollapsed;

  useEffect(() => {
    const next = validSelection(state.project, initialSelection);
    setSelection(next);
    setSurface(initialSurface ?? surfaceForSelection(next, "table") ?? "table");
    setLastSelections({});
    setError(null);
    setPendingDelete(null);
    setTableTool("select");
    setCellEditZoneId(null);
    setCardSide("front");
  }, [loadVersion]);

  const seenLoad = useRef(loadVersion);
  useEffect(() => {
    if (seenLoad.current !== loadVersion) {
      // The effect above has just chosen the selection of the opened project.
      seenLoad.current = loadVersion;
      return;
    }
    const valid =
      selection.kind === "layout"
        ? validSelection(project, { kind: "layout", id: state.layoutId })
        : validSelection(project, selection, state.layoutId);
    if (!sameSelection(valid, selection)) setSelection(valid);
    setLastSelections((current) => {
      let changed = false;
      const next = { ...current };
      for (const [kind, saved] of Object.entries(next)) {
        const validSaved = validSelection(project, saved, state.layoutId);
        if (!sameSelection(validSaved, saved)) {
          next[kind] = validSaved;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [project, selection, state.layoutId, loadVersion]);

  useEffect(() => {
    if (previousLayoutRef.current === state.layoutId) return;
    previousLayoutRef.current = state.layoutId;
    setCellEditZoneId(null);
  }, [state.layoutId]);

  useEffect(() => {
    if (cellEditZoneId === null) return;
    const layout = state.project.layouts.find((candidate) => candidate.id === state.layoutId);
    if (
      surface !== "table" ||
      selection.kind !== "zone" ||
      selection.id !== cellEditZoneId ||
      layout === undefined ||
      !layoutHasZone(layout, cellEditZoneId)
    ) {
      setCellEditZoneId(null);
    }
  }, [cellEditZoneId, selection, surface, state.layoutId, state.project.layouts]);

  useEffect(() => {
    if (tableTool !== "select") setCellEditZoneId(null);
  }, [tableTool]);

  useEffect(() => {
    if (cellEditZoneId === null) return;
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      const target = event.target;
      if (target instanceof HTMLElement && target.matches("input, textarea, select")) return;
      event.preventDefault();
      event.stopPropagation();
      setCellEditZoneId(null);
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [cellEditZoneId]);

  const changeCellEditZone = useCallback((zoneId: EntityId | null): void => {
    setCellEditZoneId(zoneId);
    if (zoneId !== null) {
      setTableTool("select");
      setSurface("table");
      setError(null);
    }
  }, []);

  const select = useCallback(
    (next: Selection, shift = false): void => {
      const actual = shift ? toggle(selection, next) : next;
      const currentAccepts = surfaceByKind(surface)?.accepts(actual) === true;
      setSelection(actual);
      if (actual.kind === "layout" && actual.id !== stateRef.current.layoutId) {
        commitState(changeLayout(stateRef.current, actual.id));
      }
      setLastSelections((current) =>
        currentAccepts ? { ...current, [surface]: actual } : current,
      );
      const target = surfaceForSelection(actual, surface);
      if (target !== undefined && target !== surface) {
        setLastSelections((current) => ({
          ...current,
          ...(currentAccepts ? { [surface]: actual } : {}),
          [target]: actual,
        }));
        setSurface(target);
      }
      setError(null);
    },
    [selection, surface, commitState],
  );

  const openSurface = useCallback(
    (kind: string): void => {
      if (kind === surface || surfaceByKind(kind) === undefined) return;
      const definition = surfaceByKind(kind);
      const saved = {
        ...lastSelections,
        ...(surfaceByKind(surface)?.accepts(selection) === true ? { [surface]: selection } : {}),
      };
      const restored = saved[kind];
      const firstFace = (stateRef.current.project.cardLayouts ?? [])[0];
      const next: Selection =
        restored !== undefined && definition?.accepts(restored) === true
          ? restored
          : definition?.accepts(selection) === true
            ? selection
            : kind === "cardFaces" && firstFace !== undefined
              ? { kind: "cardFace" as const, id: firstFace.id }
              : projectSelection;
      setLastSelections({ ...saved, [kind]: next });
      setSelection(next);
      setSurface(kind);
      setError(null);
    },
    [lastSelections, selection, surface],
  );

  useEffect(() => {
    if (surface !== "cardFaces" || selection.kind !== "project") return;
    const first = stateRef.current.project.cardLayouts?.[0];
    if (first !== undefined) select({ kind: "cardFace", id: first.id });
  }, [surface, selection.kind, select]);

  const edit = useCallback(
    (editProject: Edit, key?: string): string | null => {
      const result = applyEdit(stateRef.current, editProject, key === undefined ? {} : { key });
      if (result.error !== null) {
        setError(result.error);
        return result.error;
      }
      setError(null);
      commitState(result.state);
      return null;
    },
    [commitState],
  );

  const endEdit = useCallback((): void => {
    const current = stateRef.current;
    if (current.lastEdit === null) return;
    commitState(endEditGroup(current));
  }, [commitState]);

  const duplicate = useCallback(
    (requested?: Selection): void => {
      const target = requested ?? selection;
      let nextSelection = target;
      const message = edit((currentProject) => {
        const result = duplicateSelection(currentProject, target, stateRef.current.layoutId);
        nextSelection = result.selection;
        return result.project;
      });
      if (message === null) select(nextSelection);
    },
    [edit, select, selection],
  );

  const requestDelete = useCallback(
    (requested?: Selection): void => {
      const target = requested ?? selection;
      if (target.kind === "project") return;
      const current = stateRef.current;
      const uses = selectionUsedBy(current.project, target);
      if (uses.length === 0) {
        let nextSelection = projectSelection;
        const message = edit((currentProject) => {
          const next = deleteSelection(
            currentProject,
            target,
            stateRef.current.layoutId,
            stateRef.current.seats,
          );
          nextSelection = selectionAfterDelete(next, target);
          return next;
        });
        if (message === null) select(nextSelection);
        return;
      }
      setPendingDelete({
        selection: target,
        name: selectionName(current.project, target),
        uses,
      });
    },
    [edit, select, selection],
  );

  useHotkeys(
    [
      [
        "mod+d",
        (event: KeyboardEvent) => {
          event.preventDefault();
          duplicate();
        },
      ],
      ["delete", () => requestDelete()],
    ],
    ["INPUT", "TEXTAREA", "SELECT"],
  );

  const confirmDelete = useCallback((): void => {
    if (pendingDelete === null) return;
    const message = edit((currentProject) =>
      deleteSelection(
        currentProject,
        pendingDelete.selection,
        stateRef.current.layoutId,
        stateRef.current.seats,
      ),
    );
    if (message === null) {
      setPendingDelete(null);
      select(projectSelection);
    }
  }, [edit, pendingDelete, select]);

  const focusInspector = useCallback((): void => {
    if (narrow) setInspectorOpen(true);
    else setInspectorCollapsed(false);
  }, [narrow]);

  const onCameraChange = useCallback(
    (nextCamera: Camera | null): void => {
      setCameras((current) => ({ ...current, [surface]: nextCamera }));
    },
    [surface],
  );

  const currentSurface = surfaceByKind(surface) ?? surfaces[0]!;
  const activeTableSeat = state.seats.some((seat) => seat.id === tableSeat)
    ? tableSeat
    : (state.seats[0]?.id ?? "s1");
  const Main = currentSurface.Main;
  const Inspector = currentSurface.Inspector;
  const context = useMemo<DesignContextValue>(
    () => ({
      project,
      state,
      layoutId: state.layoutId,
      seats: state.seats,
      selection,
      select,
      surface,
      openSurface,
      duplicate,
      requestDelete,
      edit,
      endEdit,
      error,
      scheme,
      tableSeat: activeTableSeat,
      onTableSeatChange: setTableSeat,
      tableTool,
      onTableToolChange: setTableTool,
      cellEditZoneId,
      onCellEditZoneChange: changeCellEditZone,
      cardSide,
      onCardSideChange: setCardSide,
      hoveredRegion,
      onRegionHoverChange: setHoveredRegion,
      focusInspector,
      camera: cameras[surface],
      cameraResetKey: `${loadVersion}:${state.layoutId}`,
      onCameraChange,
    }),
    [
      project,
      state,
      selection,
      select,
      surface,
      openSurface,
      duplicate,
      requestDelete,
      edit,
      endEdit,
      error,
      scheme,
      tableSeat,
      activeTableSeat,
      tableTool,
      cellEditZoneId,
      changeCellEditZone,
      cardSide,
      hoveredRegion,
      focusInspector,
      cameras,
      onCameraChange,
    ],
  );

  function toggleTree(): void {
    if (narrow) setTreeOpen((current) => !current);
    else setTreeCollapsed((current) => !current);
  }

  function toggleInspector(): void {
    if (narrow) setInspectorOpen((current) => !current);
    else setInspectorCollapsed((current) => !current);
  }

  return (
    <DesignContext.Provider value={context}>
      <div
        className={`${styles.screen} ${treeHidden ? styles.treeCollapsed : ""} ${
          inspectorHidden ? styles.inspectorCollapsed : ""
        } ${narrow && treeOpen ? styles.treeOpen : ""} ${
          narrow && inspectorOpen ? styles.inspectorOpen : ""
        }`}
      >
        <aside className={styles.treePanel} aria-label="Design items panel">
          {treeHidden ? (
            <div className={styles.railHeader}>
              <ActionIcon aria-label="Show tree" variant="subtle" onClick={toggleTree}>
                <IconLayoutGrid size={18} />
              </ActionIcon>
            </div>
          ) : (
            <DesignTree onHide={toggleTree} />
          )}
        </aside>
        <section className={styles.workArea} aria-label="Design canvas">
          <Tabs
            className={styles.surfaceTabs}
            value={surface}
            onChange={(value) => {
              if (value !== null) openSurface(value);
            }}
          >
            <Tabs.List>
              {surfaces.map((item) => (
                <Tabs.Tab key={item.kind} value={item.kind} leftSection={<item.icon size={16} />}>
                  {item.label}
                </Tabs.Tab>
              ))}
              {currentSurface.Bar === undefined ? null : <currentSurface.Bar />}
            </Tabs.List>
          </Tabs>
          {error !== null ? (
            <Text className={styles.error} role="alert">
              {error}
            </Text>
          ) : null}
          <div className={styles.surfaceMain}>
            <Main />
          </div>
        </section>
        <aside className={styles.inspectorPanel} aria-label="Properties">
          {inspectorHidden ? (
            <div className={styles.railHeader}>
              <ActionIcon aria-label="Show inspector" variant="subtle" onClick={toggleInspector}>
                <IconLayoutSidebarRight size={18} />
              </ActionIcon>
            </div>
          ) : (
            <>
              <div className={styles.inspectorHeader}>
                <span className={styles.inspectorHeaderIcon}>
                  <SelectionIcon selection={selection} project={project} />
                </span>
                <div className={styles.inspectorTitle}>
                  <InspectorName key={JSON.stringify(selection)} />
                </div>
                <ActionIcon aria-label="Hide inspector" variant="subtle" onClick={toggleInspector}>
                  <IconChevronsRight size={18} />
                </ActionIcon>
              </div>
              <Inspector />
            </>
          )}
        </aside>
      </div>
      <Modal
        opened={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={pendingDelete === null ? "Delete item?" : `Delete ${pendingDelete.name}?`}
        centered
      >
        {pendingDelete === null ? null : (
          <>
            <Text>
              {pendingDelete.uses.length === 0
                ? "Delete this item?"
                : `Used by ${pendingDelete.uses.join(", ")}. Delete it anyway?`}
            </Text>
            {error !== null ? <Text role="alert">{error}</Text> : null}
            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={() => setPendingDelete(null)}>
                Cancel
              </Button>
              <Button color="danger" onClick={confirmDelete}>
                Delete
              </Button>
            </Group>
          </>
        )}
      </Modal>
    </DesignContext.Provider>
  );
}
