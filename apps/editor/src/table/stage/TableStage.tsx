import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useComputedColorScheme } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";
import type {
  CellAddress,
  EntityId,
  GameState,
  JsonValue,
  Move,
  PlayerView,
  SeatId,
} from "@web-bg/engine";
import { directionalCell } from "../../cellNames.js";
import { tablePalette } from "../../theme/palette.js";
import type { Insets } from "../camera.js";
import { nextPilePiece } from "../types.js";
import { hiddenBack } from "../layout.js";
import { backPieceKey } from "../pieceKeys.js";
import type { DiceFrames, Scene, SceneItem, ScenePieceItem, ScreenZone } from "../types.js";
import { drawMovingPiece, drawScene } from "../draw/index.js";
import type { Interaction, StageInteraction } from "../draw/index.js";
import { StageProxies } from "./StageProxies.js";
import type { OpenTopPile } from "./StageProxies.js";
import { StageTooltip } from "./StageTooltip.js";
import { ZoomControls } from "./ZoomControls.js";
import type { StageNames } from "./tooltipText.js";
import { useCamera } from "./useCamera.js";
import { useStageDrawing } from "./useStageDrawing.js";
import { useStageKeyboard } from "./useStageKeyboard.js";
import { useTableMotion } from "./useTableMotion.js";
import { useStagePointer } from "./useStagePointer.js";
import { useStagePublisher } from "./useStagePublisher.js";
import { useStageSize } from "./useStageSize.js";
import { useStageTooltip } from "./useStageTooltip.js";
import { stageMetrics } from "./stageMetrics.js";
import { useFontsReady } from "./useFontsReady.js";
import { useTableScene } from "./useTableScene.js";
import { sheetCellVisible } from "../sheets.js";
import styles from "./TableStage.module.css";
import { itemIsVisible, openPileTitle, targetAt } from "./utils.js";

const EMPTY_DICE_FRAMES: DiceFrames = new Map();

export interface OffTableMoveChoice {
  offTable: EntityId;
  move: Move;
  label: string;
}

function ownerOpenTopPiles(
  state: GameState,
  view: PlayerView | null,
  viewer: SeatId | null,
  names: StageNames,
  choices: readonly OffTableMoveChoice[],
  /** Pieces a click can answer with or pick up; a click on the pile itself opens the list. */
  legalPieces: ReadonlySet<EntityId>,
  ticks: StageInteraction["choiceOptions"],
  sources?: ReadonlyMap<EntityId, readonly { move: Move }[]>,
  canSeePiece: (id: EntityId) => boolean = () => true,
  isBackState: (id: EntityId) => boolean = () => false,
): ReadonlyMap<EntityId, OpenTopPile> {
  const result = new Map<EntityId, OpenTopPile>();
  if (view === null || viewer === null) return result;
  const componentDefinitions = new Map(
    state.project.componentDefinitions.map((definition) => [definition.id, definition]),
  );
  for (const zone of state.zones) {
    const zoneDefinition = state.project.zoneDefinitions.find(
      (candidate) => candidate.id === zone.definitionId,
    );
    if (zoneDefinition?.type !== "stack" || zoneDefinition.topVisible !== true) continue;
    if (zoneDefinition.visibility === "hidden-from-all") continue;
    if ((zone.seatId ?? zoneDefinition.owner) !== viewer) continue;
    const visibleZone = view.zones.find((candidate) => candidate.id === zone.id);
    if (visibleZone === undefined) continue;
    const pieces = (visibleZone.componentIds ?? [])
      .flatMap((id) => {
        const index = zone.componentIds.indexOf(id);
        if (index < 0) return [];
        const component = view.components.find((candidate) => candidate.id === id);
        if (component === undefined) return [];
        const definition = state.project.componentDefinitions.find(
          (candidate) => candidate.id === component.definitionId,
        );
        if (definition === undefined) return [];
        const concealed = !canSeePiece(id) || isBackState(id);
        const back = concealed ? hiddenBack(component, false, componentDefinitions, state) : null;
        const moves = choices
          .filter((candidate) => candidate.offTable === id)
          .map((candidate) => ({ label: candidate.label, move: candidate.move }));
        const select = (sources?.get(id)?.length ?? 0) > 0 || legalPieces.has(id);
        const checked = ticks?.get(id)?.checked;
        const fallback = definition.type === "card" ? "Card" : "Piece";
        const concealedName = definition.type === "card" ? "Face-down card" : "Face-down piece";
        return [
          {
            key: concealed ? backPieceKey(zone.id, index) : id,
            name: concealed ? concealedName : names.piece(id) || fallback,
            component,
            definition,
            back,
            side: (concealed ? "back" : "front") as "front" | "back",
            ...(moves.length === 0 ? {} : { moves }),
            ...(select ? { select: true } : {}),
            ...(checked === undefined ? {} : { checked }),
          },
        ];
      })
      .reverse();
    const zoneName = names.zone(zone.id) || zoneDefinition.name || "Pile";
    const seat = state.seats.find((candidate) => candidate.id === viewer);
    const name =
      zone.seatId !== null && seat !== undefined ? `${seat.displayName}'s ${zoneName}` : zoneName;
    const allCards = pieces.every((piece) => piece.definition.type === "card");
    result.set(zone.id, {
      name,
      title: openPileTitle(zoneName, zone.componentIds.length, allCards),
      pieces,
    });
  }
  return result;
}

export interface TableStageProps {
  state: GameState;
  tooltipState?: GameState | undefined;
  diceMotion?:
    | {
        framesAt(time: number): DiceFrames;
        shouldAnimate(): boolean;
        revision: number;
      }
    | undefined;
  view: PlayerView | null;
  viewer: SeatId | null;
  actor?: SeatId | null;
  play: boolean;
  values: Record<string, JsonValue>;
  sheetView?: PlayerView | null;
  sheetValues?: Record<string, JsonValue>;
  insets: Insets;
  /** Keep the tray at the canvas bottom while bars occupy the bottom inset. */
  trayBottom?: number;
  /** Additional docked height above the tray, used by the zoom controls. */
  aboveTrayInset?: number;
  onTrayHeightChange?(height: number): void;
  trayLabel?(zone: ScreenZone): string;
  trayMaxWidth?: number;
  interaction: Omit<Interaction, "hovered" | "focused">;
  names: StageNames;
  describe?(item: SceneItem): string | null;
  onPiece?(id: EntityId): void;
  onPlace?(zoneId: EntityId, cell: CellAddress | null): void;
  onSheetCell?(item: Extract<SceneItem, { kind: "sheetCell" }>): void;
  onSheetActionVisibilityChange?(ids: ReadonlySet<string>): void;
  onDrop?(id: EntityId, zoneId: EntityId, cell: CellAddress | null): void;
  onPile?(zoneId: EntityId): void;
  onPileDrop?(pileZoneId: EntityId, zoneId: EntityId, cell: CellAddress | null): void;
  pileZones?: ReadonlySet<EntityId>;
  canShuffle?(zoneId: EntityId): boolean;
  onShuffle?(zoneId: EntityId): void;
  onDropError?(): void;
  onClear?(): void;
  targetsFor?(
    item: ScenePieceItem,
  ): readonly { zoneId: EntityId; cell: CellAddress | null }[] | undefined;
  resolvePiece?(key: string): EntityId | null;
  offTableChoices?: readonly OffTableMoveChoice[];
  canSeePiece?(id: EntityId): boolean;
  isBackState?(id: EntityId): boolean;
  openTopSources?: ReadonlyMap<EntityId, readonly { move: Move }[]> | undefined;
  onOffTableMove?(move: Move): void;
}

/** The interactive, redacted table scene and its keyboard and pointer controls. */
export function TableStage({
  state,
  tooltipState,
  diceMotion,
  view,
  viewer,
  actor,
  play,
  values,
  sheetView,
  sheetValues,
  insets,
  trayBottom,
  aboveTrayInset = 0,
  onTrayHeightChange,
  trayLabel,
  trayMaxWidth,
  interaction,
  names,
  describe,
  onPiece,
  onPlace,
  onSheetCell,
  onSheetActionVisibilityChange,
  onDrop,
  onPile,
  onPileDrop,
  pileZones,
  canShuffle,
  onShuffle,
  onDropError,
  onClear,
  targetsFor,
  resolvePiece,
  offTableChoices = [],
  canSeePiece,
  isBackState,
  openTopSources,
  onOffTableMove,
}: TableStageProps) {
  const scheme = useComputedColorScheme("light");
  const reducedMotion = useReducedMotion() === true;
  const fonts = useFontsReady();
  const palette = useMemo(() => tablePalette(scheme), [scheme]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const proxyRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const sceneRef = useRef<Scene | null>(null);
  const { containerRef, size, sizeRef, insetsRef } = useStageSize(insets);
  const { camera, fit, zoomCentre, panByPoints, handleCameraKey } = useCamera({
    canvasRef,
    sceneRef,
    sizeRef,
    insetsRef,
  });
  const [lookThroughZone, setLookThroughZone] = useState<EntityId | null>(null);
  const openTopPiles = useMemo(
    () =>
      ownerOpenTopPiles(
        state,
        view,
        viewer,
        names,
        offTableChoices,
        interaction.legalPieces,
        interaction.choiceOptions,
        openTopSources,
        canSeePiece,
        isBackState,
      ),
    [
      state,
      view,
      viewer,
      names,
      offTableChoices,
      interaction.legalPieces,
      interaction.choiceOptions,
      openTopSources,
      canSeePiece,
      isBackState,
    ],
  );
  const openTopZones = useMemo(() => new Set(openTopPiles.keys()), [openTopPiles]);
  const describeStage = useCallback(
    (item: SceneItem): string | null => {
      const ordinary = describe?.(item) ?? null;
      if (ordinary !== null) return ordinary;
      const zoneId =
        item.kind === "piece" ? item.piece.zoneId : item.kind === "zone" ? item.zoneId : null;
      const pile = zoneId === null ? undefined : openTopPiles.get(zoneId);
      if (pile === undefined) return ordinary;
      if (item.kind === "zone" || (item.kind === "piece" && item.piece.openTop === true)) {
        return `Look through ${pile.name}`;
      }
      return ordinary;
    },
    [describe, openTopPiles],
  );
  const { layout, hiddenZones, scene, proxies, itemIsUsable } = useTableScene({
    state,
    view,
    viewer,
    ...(actor === undefined ? {} : { actor }),
    play,
    values,
    ...(sheetView === undefined ? {} : { sheetView }),
    ...(sheetValues === undefined ? {} : { sheetValues }),
    insets,
    ...(trayBottom === undefined ? {} : { trayBottom }),
    ...(trayLabel === undefined ? {} : { trayLabel }),
    ...(trayMaxWidth === undefined ? {} : { trayMaxWidth }),
    size,
    camera,
    canvasRef,
    sceneRef,
    describe: describeStage,
    fontsReady: fonts.ready,
    pileZones,
    openTopZones,
  });

  const visibleSheetActionKey = useMemo(() => {
    const candidates =
      interaction.sheetActionCandidates ?? interaction.actionableSheetCells ?? new Set<string>();
    const ids = scene.items
      .filter(
        (item) =>
          item.kind === "sheetCell" && candidates.has(item.id) && sheetCellVisible(item.box, size),
      )
      .map((item) => item.id)
      .sort();
    return ids.join("\u0000");
  }, [interaction.sheetActionCandidates, interaction.actionableSheetCells, scene, size]);
  useEffect(() => {
    if (onSheetActionVisibilityChange === undefined) return;
    const ids = new Set(visibleSheetActionKey === "" ? [] : visibleSheetActionKey.split("\u0000"));
    onSheetActionVisibilityChange(ids);
  }, [onSheetActionVisibilityChange, visibleSheetActionKey]);

  const trayHeight = scene.tray?.height ?? 0;
  useEffect(() => {
    onTrayHeightChange?.(trayHeight);
  }, [onTrayHeightChange, trayHeight]);
  const motion = useTableMotion({ scene, state, viewer, play, viewGiven: !!view, reducedMotion });
  const activate = useCallback(
    (item: SceneItem | null): void => {
      if (item?.kind === "piece" && item.motionOnly === true) return;
      if (item === null) {
        setLookThroughZone(null);
        onClear?.();
        return;
      }
      const openTopZone =
        item.kind === "piece" ? item.piece.zoneId : item.kind === "zone" ? item.zoneId : null;
      if (openTopZone !== null && openTopPiles.has(openTopZone)) {
        setLookThroughZone((current) => (current === openTopZone ? null : openTopZone));
        return;
      }
      const hiddenPile =
        item.kind === "piece" &&
        item.piece.componentId === null &&
        item.piece.top === true &&
        pileZones?.has(item.piece.zoneId) === true;
      if (!itemIsVisible(item) && !hiddenPile) return;
      if ("zoneId" in item && hiddenZones.has(item.zoneId) && !itemIsUsable(item)) return;
      if (
        item.kind === "piece" &&
        (item.piece.componentId !== null || item.piece.choosable === true)
      ) {
        const pilePiece = nextPilePiece(item, interaction.choiceOptions, resolvePiece);
        onPiece?.(pilePiece ?? item.piece.key);
      } else if (
        item.kind === "piece" &&
        item.piece.top === true &&
        pileZones?.has(item.piece.zoneId) === true
      ) {
        onPile?.(item.piece.zoneId);
      } else if (item.kind === "sheetCell") {
        onSheetCell?.(item);
      } else if (item.kind === "cell") {
        onPlace?.(item.zoneId, item.cell);
      } else if (item.kind === "zone") {
        if (hiddenZones.has(item.zoneId) && pileZones?.has(item.zoneId) === true) {
          onPile?.(item.zoneId);
        } else {
          onPlace?.(item.zoneId, null);
        }
      }
    },
    [
      hiddenZones,
      itemIsUsable,
      onClear,
      onPiece,
      onPile,
      onPlace,
      onSheetCell,
      openTopPiles,
      pileZones,
    ],
  );
  useEffect(() => {
    setLookThroughZone((current) =>
      current !== null && !openTopPiles.has(current) ? null : current,
    );
  }, [openTopPiles]);
  const onLookThrough = useCallback((zoneId: EntityId | null): void => {
    setLookThroughZone((current) => (current === zoneId ? null : zoneId));
  }, []);

  const activateScene = useStagePublisher(sceneRef, motion.drawnSceneRef);
  const pointer = useStagePointer({
    scene,
    sceneRef,
    itemIsUsable,
    activate,
    activateScene,
    panByPoints,
    onClear,
    onDrop,
    onPileDrop,
    pileZones,
    onDropError,
    targetsFor,
    onDragEnd: motion.dragEnded,
  });
  const { drag, hovered } = pointer;
  const keyboard = useStageKeyboard({
    proxies,
    proxyRefs,
    handleCameraKey,
    activateScene,
    cellTarget: (item, key, shift) => {
      if (item.kind !== "cell") return null;
      const zone = layout.zones.find((candidate) => candidate.zoneId === item.zoneId);
      if (zone === undefined) return null;
      const cell = directionalCell(zone.definition, item.cell, key, shift);
      if (cell === null) return null;
      const id = `cell:${item.zoneId}:${cell.row}:${cell.column}`;
      return proxies.some((entry) => entry.item.id === id) ? id : null;
    },
    onEscape: () => {
      pointer.cancelDrag();
      setLookThroughZone(null);
      onClear?.();
    },
  });
  const { focused, activeRovingId } = keyboard;
  const dragTargets = drag === null ? interaction.legalTargets : (targetsFor?.(drag.item) ?? []);
  const dragTarget = drag === null ? null : targetAt(scene, drag.point, dragTargets);
  const drawInteraction = useMemo<StageInteraction>(
    () => ({
      ...interaction,
      ...(resolvePiece === undefined ? {} : { resolvePiece }),
      hovered: drag === null ? hovered : (dragTarget?.item.id ?? null),
      focused,
      legalTargets: drag === null ? interaction.legalTargets : dragTargets,
      quietTargets: drag === null && (interaction.quietTargets ?? interaction.selected === null),
      ...(drag === null ? {} : { drag: { id: drag.item.id, point: drag.point } }),
    }),
    [interaction, drag, dragTarget, hovered, focused, dragTargets, resolvePiece],
  );
  const render = useCallback(
    (context: CanvasRenderingContext2D, time: number): void => {
      const displayed = motion.sceneAtNow(time);
      const diceFrames = diceMotion?.framesAt(time) ?? EMPTY_DICE_FRAMES;
      drawScene(context, displayed.scene, state, drawInteraction, palette, diceFrames, time);
      for (const piece of displayed.moving) {
        drawMovingPiece(context, piece.item, state, palette, diceFrames);
      }
    },
    [state, drawInteraction, palette, motion.sceneAtNow, diceMotion],
  );
  const shuffleZone = useCallback(
    (item: SceneItem | null): EntityId | null => {
      if (item?.kind === "piece" && item.piece.componentId === null) {
        return item.piece.zoneId;
      }
      if (item?.kind === "zone" && hiddenZones.has(item.zoneId)) return item.zoneId;
      return null;
    },
    [hiddenZones],
  );
  const shuffleItem = useCallback(
    (item: SceneItem): void => {
      const zoneId = shuffleZone(item);
      if (zoneId !== null && pileZones?.has(zoneId) === true && canShuffle?.(zoneId) === true) {
        onShuffle?.(zoneId);
      }
    },
    [canShuffle, onShuffle, pileZones, shuffleZone],
  );
  const { imageRevision } = useStageDrawing({
    canvasRef,
    size,
    render,
    shouldAnimate: () =>
      motion.shouldAnimate() ||
      (diceMotion?.shouldAnimate() ?? false) ||
      ((interaction.sheetHighlights?.size ?? 0) > 0 && !reducedMotion),
    revision: motion.revision + (diceMotion?.revision ?? 0) + fonts.revision,
  });

  const {
    item: tooltipItem,
    text: tooltipText,
    box: tooltipBox,
    lift: tooltipLift,
  } = useStageTooltip({
    state: tooltipState ?? state,
    layout,
    scene,
    hiddenZones,
    names,
    hovered,
    focused,
    selected: interaction.selected,
    pileZones,
    view,
    ...(resolvePiece === undefined ? {} : { resolvePiece }),
  });
  const { percentage, controlsBottom } = stageMetrics(scene, insets, size, aboveTrayInset);
  const hoveredUsable = proxies.some((entry) => entry.item.id === hovered);
  const tooltipShuffleZone = tooltipItem === undefined ? null : shuffleZone(tooltipItem);
  const tooltipCanShuffle =
    tooltipShuffleZone !== null &&
    pileZones?.has(tooltipShuffleZone) === true &&
    canShuffle?.(tooltipShuffleZone) === true;
  return (
    <div
      ref={containerRef}
      className={styles.stage}
      onKeyDown={keyboard.handleKeyDown}
      onBlur={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          keyboard.clearFocus();
        }
      }}
    >
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label="Game table"
        tabIndex={proxies.length === 0 ? 0 : -1}
        style={{ cursor: drag !== null ? "grabbing" : hoveredUsable ? "pointer" : "default" }}
        onFocus={activateScene}
        onPointerDown={pointer.handlePointerDown}
        onPointerMove={pointer.handlePointerMove}
        onPointerUp={pointer.handlePointerUp}
        onPointerCancel={pointer.handlePointerCancel}
        onPointerLeave={pointer.handlePointerLeave}
      />
      <StageProxies
        state={state}
        proxies={proxies}
        proxyRefs={proxyRefs}
        activeRovingId={activeRovingId}
        onFocus={keyboard.proxyFocus}
        onActivate={activate}
        onShuffle={shuffleItem}
        openTopPiles={openTopPiles}
        openTopZone={lookThroughZone}
        onLookThrough={onLookThrough}
        {...(onOffTableMove === undefined ? {} : { onOffTableMove })}
        {...(onPiece === undefined ? {} : { onSelectPiece: onPiece })}
        choiceOptions={interaction.choiceOptions}
        {...(resolvePiece === undefined ? {} : { resolvePiece })}
      />
      <ZoomControls
        percentage={percentage}
        bottom={controlsBottom}
        onZoomOut={() => zoomCentre(1 / 1.2)}
        onReset={fit}
        onZoomIn={() => zoomCentre(1.2)}
      />
      {tooltipItem !== undefined && tooltipText !== null && tooltipBox !== null ? (
        <StageTooltip
          state={tooltipState ?? state}
          item={tooltipItem}
          text={tooltipText}
          box={tooltipBox}
          stageSize={size}
          palette={palette}
          revision={imageRevision}
          lift={tooltipLift}
          canShuffle={tooltipCanShuffle}
          onShuffle={() => {
            if (tooltipShuffleZone !== null) onShuffle?.(tooltipShuffleZone);
          }}
        />
      ) : null}
    </div>
  );
}

export default TableStage;
