import { useCallback, useEffect, useState } from "react";
import type { ComponentDefinition, Point, Project } from "@web-bg/engine";

import { tokens } from "../../theme/tokens.js";
import type { Scheme } from "../../theme/tokens.js";
import { defaultTokenAppearance } from "../../table/draw/defaults.js";
import { customPoints } from "../../table/draw/token.js";
import { useStageSize } from "../../table/stage/useStageSize.js";
import { PiecePicture } from "../PiecePicture.js";
import { addPoint, removePoint } from "../canvas/geometry.js";
import { Overlay } from "../canvas/Overlay.js";
import type { OverlayPhase, ScreenBox, ScreenPoint } from "../canvas/types.js";
import { useGestureSession } from "../canvas/useGestureSession.js";
import type { GestureSession } from "../canvas/useGestureSession.js";
import { useDesign } from "../context.js";
import { EditError } from "../edit.js";
import { updatePiece } from "../edits/pieces.js";
import {
  customDelta,
  customPointFromScreen,
  defaultCustomShape,
  moveCustomPoints,
} from "../tokenShape.js";
import styles from "./TokenShapeEditor.module.css";

const INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

type Operation = { kind: "shape" } | { kind: "point"; index: number };

interface ShapeSession extends GestureSession {
  operation: Operation;
  points: Point[];
  nextPoints: Point[];
  box: ScreenBox;
}

interface Draft {
  project: Project;
  points: Point[];
}

export function TokenShapeEditor({
  pieces,
  scheme,
}: {
  pieces: readonly ComponentDefinition[];
  scheme: Scheme;
}) {
  const first = pieces[0];
  if (first === undefined) return null;
  return <TokenShapeEditorContent first={first} pieces={pieces} scheme={scheme} />;
}

function TokenShapeEditorContent({
  first,
  pieces,
  scheme,
}: {
  first: ComponentDefinition;
  pieces: readonly ComponentDefinition[];
  scheme: Scheme;
}) {
  const { project, edit, endEdit } = useDesign();
  const [draft, setDraft] = useState<Draft | null>(null);
  const { containerRef, size } = useStageSize(INSETS);
  const handleCancel = useCallback(() => setDraft(null), []);
  const sessionController = useGestureSession<ShapeSession>({
    project,
    edit,
    onCancel: handleCancel,
  });
  const pieceKey = pieces.map((piece) => piece.id).join(":");

  const updateProject = useCallback(
    (current: Project, points: readonly Point[]): Project => {
      let next = current;
      const seatColours = tokens.seats[scheme].map((seat) => seat.fill);
      for (const piece of pieces) {
        const appearance = defaultTokenAppearance(piece, next, seatColours);
        if (appearance === null) continue;
        next = updatePiece(next, piece.id, {
          appearance: {
            ...appearance,
            shape: "custom",
            customShape: points.map((point) => ({ ...point })),
          },
        });
      }
      return next;
    },
    [pieces, scheme],
  );

  const seatColours = tokens.seats[scheme].map((seat) => seat.fill);
  const appearance = defaultTokenAppearance(first, project, seatColours)!;
  const points = appearance.customShape ?? defaultCustomShape;
  const editorSize = Math.max(120, Math.min(280, size.width || 280));
  const box: ScreenBox = { x: 2, y: 2, width: editorSize - 4, height: editorSize - 4 };
  const displayProject = draft?.project ?? project;
  const displayPoints = draft?.points ?? points;
  const displayAppearance =
    defaultTokenAppearance(first, displayProject, seatColours) ?? appearance;
  const screenPoints = customPoints({ ...displayAppearance, customShape: displayPoints }, box);

  function beginSession(operation: Operation): ShapeSession | null {
    if (sessionController.sessionRef.current !== null) return null;
    const session: ShapeSession = {
      project,
      operation,
      points: points.map((point) => ({ ...point })),
      nextPoints: points.map((point) => ({ ...point })),
      box,
    };
    return sessionController.begin(session);
  }

  function updateSession(session: ShapeSession, delta: ScreenPoint): void {
    if (sessionController.sessionRef.current !== session) return;
    const movement = customDelta(session.points, session.box, delta);
    const pointIndex = session.operation.kind === "point" ? session.operation.index : -1;
    const next =
      session.operation.kind === "shape"
        ? moveCustomPoints(session.points, movement)
        : session.points.map((point, index) =>
            index === pointIndex ? { x: point.x + movement.x, y: point.y + movement.y } : point,
          );
    session.nextPoints = next;
    setDraft({ project: updateProject(session.project, next), points: next });
  }

  function commitSession(session: ShapeSession): void {
    if (sessionController.sessionRef.current !== session) return;
    sessionController.commit(session, (current) => updateProject(current, session.nextPoints), {
      onCommit: () => setDraft(null),
    });
  }

  function keyboardMove(operation: Operation, delta: Point, shift: boolean): void {
    if (sessionController.active) return;
    const step = shift ? 1 : 0.5;
    const movement = { x: delta.x * step, y: delta.y * step };
    const next =
      operation.kind === "shape"
        ? moveCustomPoints(points, movement)
        : points.map((point, index) =>
            index === operation.index
              ? { x: point.x + movement.x, y: point.y + movement.y }
              : point,
          );
    edit(
      (current) => updateProject(current, next),
      operation.kind === "shape" ? "token-shape-arrows" : "token-point-arrows",
    );
  }

  function shapeMove(delta: ScreenPoint, phase: OverlayPhase, shift = false): void {
    if (phase === "start") {
      beginSession({ kind: "shape" });
      return;
    }
    if (phase === "key") {
      keyboardMove({ kind: "shape" }, delta, shift);
      return;
    }
    const session = sessionController.sessionRef.current;
    if (session?.operation.kind !== "shape") return;
    if (phase === "draft") updateSession(session, delta);
    if (phase === "commit") commitSession(session);
    if (phase === "cancel") sessionController.cancel();
  }

  function pointMove(index: number, delta: ScreenPoint, phase: OverlayPhase, shift = false): void {
    if (phase === "start") {
      beginSession({ kind: "point", index });
      return;
    }
    if (phase === "key") {
      keyboardMove({ kind: "point", index }, delta, shift);
      return;
    }
    const session = sessionController.sessionRef.current;
    if (session?.operation.kind !== "point" || session.operation.index !== index) return;
    if (phase === "draft") updateSession(session, delta);
    if (phase === "commit") commitSession(session);
    if (phase === "cancel") sessionController.cancel();
  }

  function addPointAt(edge: number, point: ScreenPoint): void {
    if (sessionController.active) return;
    const next = addPoint(points, customPointFromScreen(point, points, box), edge + 1);
    edit((current) => updateProject(current, next), "token-point-add");
  }

  function removePointAt(index: number): void {
    if (sessionController.active) return;
    if (points.length <= 3) {
      edit(() => {
        throw new EditError("A free shape needs at least three points.");
      });
      return;
    }
    edit((current) => updateProject(current, removePoint(points, index)), "token-point-remove");
  }

  useEffect(() => {
    if (sessionController.sessionRef.current !== null) sessionController.cancel();
  }, [pieceKey, sessionController.cancel, sessionController.sessionRef]);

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

  return (
    <div
      ref={containerRef}
      className={styles.editor}
      aria-label="Token free shape"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) endEdit();
      }}
    >
      <PiecePicture
        definition={first}
        project={displayProject}
        scheme={scheme}
        token={{ ...displayAppearance, shape: "custom", customShape: displayPoints }}
        size={editorSize}
      />
      <Overlay
        name="Token shape"
        size={{ width: editorSize, height: editorSize }}
        box={box}
        points={screenPoints}
        bodyInteractive
        outline
        showHandles={false}
        onMove={shapeMove}
        onPointMove={pointMove}
        onPointAdd={addPointAt}
        onPointRemove={removePointAt}
      />
    </div>
  );
}
