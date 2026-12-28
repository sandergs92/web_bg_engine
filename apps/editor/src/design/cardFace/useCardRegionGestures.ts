import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { CardRegionDefinition, EntityId, Point, Project, Size } from "@web-bg/engine";

import { canvasPoint, DRAG_THRESHOLD } from "../../table/stage/utils.js";
import type { SnapGuides } from "../canvas/geometry.js";
import type { CanvasHandle, OverlayPhase, ScreenBox } from "../canvas/types.js";
import { useGestureSession } from "../canvas/useGestureSession.js";
import type { GestureSession } from "../canvas/useGestureSession.js";
import { useDesign } from "../context.js";
import { updateRegion } from "../edits/cardFaces.js";
import type { Selection } from "../selection.js";
import {
  moveRegion,
  replaceCardRegion,
  resizeRegion,
  regionsAt,
  regionSizeBadge,
  REGION_STEP,
} from "./geometry.js";

interface CardGestureOptions {
  faceId: EntityId;
  card: Size;
  scale: number;
  cardBox: ScreenBox;
  enabled: boolean;
}

type Operation =
  | { kind: "move"; regionId: EntityId }
  | { kind: "resize"; regionId: EntityId; handle: CanvasHandle };

interface RegionSession extends GestureSession {
  operation: Operation;
  faceId: EntityId;
  card: Size;
  scale: number;
  region: CardRegionDefinition;
  nextRegion: CardRegionDefinition;
  others: CardRegionDefinition[];
}

interface DraftView {
  project: Project;
  guides: SnapGuides;
  badge?: string;
}

interface Press {
  pointerId: number;
  start: Point;
  session?: RegionSession;
  moved: boolean;
  cycleTo?: EntityId;
}

function direction(key: string): Point | null {
  if (key === "ArrowLeft") return { x: -1, y: 0 };
  if (key === "ArrowRight") return { x: 1, y: 0 };
  if (key === "ArrowUp") return { x: 0, y: -1 };
  if (key === "ArrowDown") return { x: 0, y: 1 };
  return null;
}

function geometry(region: CardRegionDefinition) {
  return { x: region.x, y: region.y, width: region.width, height: region.height };
}

/** Card-region pointer and keyboard gestures, with the same transaction rules as the table. */
export function useCardRegionGestures({
  faceId,
  card,
  scale,
  cardBox,
  enabled,
}: CardGestureOptions) {
  const { project, selection, select, edit } = useDesign();
  const pressRef = useRef<Press | null>(null);
  const [draft, setDraft] = useState<DraftView | null>(null);
  const handleCancel = useCallback((): void => {
    pressRef.current = null;
    setDraft(null);
  }, []);
  const sessionController = useGestureSession<RegionSession>({
    project,
    edit,
    onCancel: handleCancel,
  });
  const dragRef = sessionController.sessionRef;
  const cancelSession = useCallback(
    (): void => sessionController.cancel(),
    [sessionController.cancel],
  );

  function currentRegion(current: Project, regionId: EntityId) {
    const face = (current.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
    return face?.regions.find((candidate) => candidate.id === regionId);
  }

  function beginSession(operation: Operation): RegionSession | null {
    if (dragRef.current !== null) return null;
    const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
    const regionId = operation.regionId;
    const region = face?.regions.find((candidate) => candidate.id === regionId);
    if (face === undefined || region === undefined) return null;
    const session: RegionSession = {
      project,
      operation,
      faceId,
      card,
      scale,
      region,
      nextRegion: region,
      others: face.regions.filter((candidate) => candidate.id !== regionId),
    };
    return sessionController.begin(session);
  }

  function updateSession(session: RegionSession, result: ReturnType<typeof moveRegion>): void {
    if (dragRef.current !== session) return;
    session.nextRegion = result.region;
    setDraft({
      project: replaceCardRegion(session.project, session.faceId, result.region),
      guides: result.guides,
      ...(session.operation.kind === "resize" ? { badge: regionSizeBadge(result.region) } : {}),
    });
  }

  function updateMove(session: RegionSession, delta: Point): void {
    if (session.operation.kind !== "move") return;
    const result = moveRegion(
      session.region,
      session.others,
      session.card,
      { x: delta.x / session.scale, y: delta.y / session.scale },
      session.scale,
    );
    updateSession(session, result);
  }

  function updateResize(session: RegionSession, delta: Point): void {
    if (session.operation.kind !== "resize") return;
    const result = resizeRegion(
      session.region,
      session.others,
      session.card,
      session.operation.handle,
      { x: delta.x / session.scale, y: delta.y / session.scale },
      session.scale,
    );
    updateSession(session, result);
  }

  function commitSession(session: RegionSession): void {
    if (dragRef.current !== session) return;
    const region = session.nextRegion;
    pressRef.current = null;
    sessionController.commit(
      session,
      (current) => updateRegion(current, session.faceId, region.id, geometry(region)),
      { onCommit: () => setDraft(null) },
    );
  }

  const pointFor = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): Point =>
      canvasPoint(event.currentTarget, event.clientX, event.clientY),
    [],
  );

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (!enabled) {
      select({ kind: "cardFace", id: faceId });
      return;
    }
    if (event.button !== 0 || dragRef.current !== null) return;
    const point = pointFor(event);
    const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
    const cardPoint = {
      x: (point.x - cardBox.x) / scale,
      y: (point.y - cardBox.y) / scale,
    };
    const selectedId =
      selection.kind === "region" && selection.faceId === faceId ? selection.id : undefined;
    const hits = regionsAt(cardPoint, face?.regions ?? []);
    const selectedHit = hits.find((region) => region.id === selectedId);
    const hit = selectedHit ?? hits[0];
    if (hit === undefined) {
      select({ kind: "cardFace", id: faceId });
      event.currentTarget.focus();
      return;
    }
    const requested: Selection = { kind: "region", faceId, id: hit.id };
    select(requested);
    const session = beginSession({ kind: "move", regionId: hit.id });
    const selectedIndex = selectedHit === undefined ? -1 : hits.indexOf(selectedHit);
    const cycleTo =
      selectedIndex >= 0 && hits.length > 1
        ? hits[(selectedIndex + 1) % hits.length]?.id
        : undefined;
    pressRef.current = {
      pointerId: event.pointerId,
      start: point,
      moved: false,
      ...(session === null ? {} : { session }),
      ...(cycleTo === undefined ? {} : { cycleTo }),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    event.preventDefault();
  }

  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const point = pointFor(event);
    const press = pressRef.current;
    if (press === null || press.pointerId !== event.pointerId) return;
    const distance = Math.hypot(point.x - press.start.x, point.y - press.start.y);
    if (!press.moved && distance < DRAG_THRESHOLD) return;
    press.moved = true;
    if (press.session !== undefined) {
      updateMove(press.session, { x: point.x - press.start.x, y: point.y - press.start.y });
    }
  }

  function pointerUp(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const press = pressRef.current;
    if (press === null || press.pointerId !== event.pointerId) return;
    if (press.session !== undefined) {
      if (press.moved) commitSession(press.session);
      else cancelSession();
    }
    if (!press.moved && press.cycleTo !== undefined) {
      select({ kind: "region", faceId, id: press.cycleTo });
    }
    pressRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function pointerCancel(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (pressRef.current?.session !== undefined) cancelSession();
    else pressRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function keyboardMove(delta: Point, shift: boolean): void {
    if (selection.kind !== "region" || selection.faceId !== faceId) return;
    const region = currentRegion(project, selection.id);
    if (region === undefined) return;
    const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
    const others = face?.regions.filter((candidate) => candidate.id !== region.id) ?? [];
    const movement = {
      x: delta.x * (shift ? 1 : REGION_STEP),
      y: delta.y * (shift ? 1 : REGION_STEP),
    };
    const result = moveRegion(region, others, card, movement, 1, false);
    edit(
      (current) => updateRegion(current, faceId, region.id, geometry(result.region)),
      "card-region-arrows",
    );
  }

  function keyboardResize(
    regionId: EntityId,
    handle: CanvasHandle,
    delta: Point,
    shift: boolean,
  ): void {
    const region = currentRegion(project, regionId);
    if (region === undefined) return;
    const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
    const others = face?.regions.filter((candidate) => candidate.id !== regionId) ?? [];
    const movement = {
      x: Math.sign(delta.x) * (shift ? 1 : REGION_STEP),
      y: Math.sign(delta.y) * (shift ? 1 : REGION_STEP),
    };
    const result = resizeRegion(region, others, card, handle, movement, 1, false);
    edit(
      (current) => updateRegion(current, faceId, regionId, geometry(result.region)),
      `card-region-resize-${handle}`,
    );
  }

  function overlayResize(
    regionId: EntityId,
    handle: CanvasHandle,
    delta: Point,
    phase: OverlayPhase,
    shift = false,
  ): void {
    if (!enabled) {
      cancelSession();
      return;
    }
    if (phase === "start") {
      beginSession({ kind: "resize", regionId, handle });
      return;
    }
    if (phase === "key") {
      keyboardResize(regionId, handle, delta, shift);
      return;
    }
    const session = dragRef.current;
    if (session?.operation.kind !== "resize" || session.operation.regionId !== regionId) return;
    if (session.operation.handle !== handle) return;
    if (phase === "draft") updateResize(session, delta);
    if (phase === "commit") commitSession(session);
    if (phase === "cancel") cancelSession();
  }

  function keyDown(event: ReactKeyboardEvent<HTMLCanvasElement>): boolean {
    if (!enabled) {
      if (event.key !== "Escape") return false;
      event.preventDefault();
      event.stopPropagation();
      select({ kind: "cardFace", id: faceId });
      return true;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (dragRef.current !== null) cancelSession();
      else select({ kind: "cardFace", id: faceId });
      return true;
    }
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && (key === "z" || key === "d")) {
      if (dragRef.current !== null) {
        event.preventDefault();
        event.stopPropagation();
        return true;
      }
      return false;
    }
    if (event.key === "Delete" && dragRef.current !== null) {
      event.preventDefault();
      event.stopPropagation();
      return true;
    }
    const delta = direction(event.key);
    if (delta === null) return false;
    event.preventDefault();
    event.stopPropagation();
    if (dragRef.current !== null) return true;
    if (selection.kind === "region" && selection.faceId === faceId) {
      keyboardMove(delta, event.shiftKey);
      return true;
    }
    return false;
  }

  useEffect(() => {
    if (dragRef.current !== null) cancelSession();
  }, [
    enabled,
    faceId,
    card.width,
    card.height,
    scale,
    cardBox.x,
    cardBox.y,
    cancelSession,
    dragRef,
  ]);

  useEffect(() => {
    if (!sessionController.active) return;
    const suppress = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (event.key === "Delete" || (mod && (key === "d" || key === "z"))) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", suppress, { capture: true });
    return () => window.removeEventListener("keydown", suppress, { capture: true });
  }, [sessionController.active]);

  return {
    displayProject: draft?.project ?? project,
    draft,
    dragging: sessionController.active,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    pointerLostCapture: pointerCancel,
    keyDown,
    overlayResize,
    cancelSession,
  };
}
