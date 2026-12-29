import { useCallback, useEffect, useRef, useState } from "react";
import type { EntityId, GameEvent, GameState } from "@web-bg/engine";
import type { DiceFrame, DiceFrames, Scene } from "../types.js";

export type { DiceFrame, DiceFrames } from "../types.js";

interface RollItem {
  componentId: EntityId;
  fromState: string | null;
  finalState: string | null;
  faces: readonly (string | null)[];
  /** Absolute start time, including this die's stagger. */
  start: number;
  delay: number;
  index: number;
}

export interface DiceMotion {
  start: number;
  end: number;
  items: readonly RollItem[];
}

const ROLL_MS = 500;
const STAGGER_MS = 60;
const FACE_MS = 90;
const EMPTY_FRAMES: DiceFrames = new Map();

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function visibleDice(scene: Scene): ReadonlySet<EntityId> {
  return new Set(
    scene.items.flatMap((item) =>
      item.kind === "piece" && item.piece.componentId !== null && item.piece.back === null
        ? [item.piece.componentId]
        : [],
    ),
  );
}

function planDiceMotionForPieces(
  previous: GameState,
  current: GameState,
  events: readonly GameEvent[],
  visible: ReadonlySet<EntityId>,
  start: number,
  reducedMotion: boolean,
): DiceMotion | null {
  if (reducedMotion || current.sequence.nextEventSequence <= previous.sequence.nextEventSequence) {
    return null;
  }
  const firstSequence = previous.sequence.nextEventSequence;
  const endSequence = current.sequence.nextEventSequence;
  const latest = new Map<EntityId, GameEvent>();
  for (const event of events) {
    if (event.type !== "component.rolled") continue;
    if (event.sequence < firstSequence || event.sequence >= endSequence) continue;
    const id = event.payload.componentId;
    if (typeof id === "string" && visible.has(id)) latest.set(id, event);
  }
  const items: RollItem[] = [];
  for (const [componentId] of latest) {
    const component = current.components.find((candidate) => candidate.id === componentId);
    const before = previous.components.find((candidate) => candidate.id === componentId);
    const definition = current.project.componentDefinitions.find(
      (candidate) => candidate.id === component?.definitionId,
    );
    if (component === undefined || definition?.appearance?.kind !== "die") continue;
    const finalState = component.state;
    const alternatives = definition.appearance.faces
      .map((face) => face.id)
      .filter((id) => id !== finalState);
    const faces: readonly (string | null)[] = alternatives.length > 0 ? alternatives : [null];
    let fromState = before?.state ?? null;
    if (fromState === finalState) fromState = faces[0] ?? null;
    const delay = items.length * STAGGER_MS;
    items.push({
      componentId,
      fromState,
      finalState,
      faces,
      start: start + delay,
      delay,
      index: items.length,
    });
  }
  if (items.length === 0) return null;
  const end = Math.max(...items.map((item) => item.start + ROLL_MS));
  return { start, end, items };
}

/** Plan only rolls present in the new events and visible in the current scene. */
export function planDiceMotion(
  previous: GameState,
  current: GameState,
  events: readonly GameEvent[],
  scene: Scene,
  start: number,
  reducedMotion: boolean,
): DiceMotion | null {
  return planDiceMotionForPieces(
    previous,
    current,
    events,
    visibleDice(scene),
    start,
    reducedMotion,
  );
}

/** Keep unrolled dice in flight when a later roll replaces only some of them. */
export function mergeDiceMotion(
  current: DiceMotion | null,
  next: DiceMotion | null,
  time: number,
): DiceMotion | null {
  if (next === null) return current !== null && time < current.end ? current : null;
  if (current === null || time >= current.end) return next;
  const replaced = new Set(next.items.map((item) => item.componentId));
  const retained = current.items.filter(
    (item) => !replaced.has(item.componentId) && item.start + ROLL_MS > time,
  );
  const items = [...retained, ...next.items];
  if (items.length === 0) return next;
  return {
    start: Math.min(current.start, next.start),
    end: Math.max(...items.map((item) => item.start + ROLL_MS)),
    items,
  };
}

function frame(state: string | null, rotation = 0, scaleX = 1): DiceFrame {
  return { state, rotation, scaleX };
}

/** Return the temporary faces; completed dice simply use the final scene. */
export function diceFramesAt(motion: DiceMotion | null, time: number): DiceFrames {
  if (motion === null || time >= motion.end) return EMPTY_FRAMES;
  const result = new Map<EntityId, DiceFrame>();
  for (const item of motion.items) {
    const local = time - item.start;
    if (local < 0) {
      result.set(item.componentId, frame(item.fromState));
      continue;
    }
    if (local >= ROLL_MS) continue;
    const progress = local / ROLL_MS;
    const faceIndex = (Math.floor(local / FACE_MS) + item.index) % item.faces.length;
    const state = item.faces[faceIndex] ?? null;
    const rotation = Math.sin(progress * Math.PI * 4) * 0.12;
    const scaleX = 0.88 + 0.12 * Math.abs(Math.cos(progress * Math.PI * 2));
    result.set(item.componentId, frame(state, rotation, scaleX));
  }
  return result;
}

interface DiceMotionOptions {
  state: GameState;
  events?: readonly GameEvent[] | undefined;
  visiblePieces: ReadonlySet<EntityId>;
  reducedMotion: boolean;
}

/** Own the shared roll clock used by both the canvas and the DOM result gate. */
export function useDiceMotion({
  state,
  events = [],
  visiblePieces,
  reducedMotion,
}: DiceMotionOptions) {
  const motionRef = useRef<DiceMotion | null>(null);
  const previousStateRef = useRef<GameState | null>(null);
  const reducedRef = useRef(reducedMotion);
  const plannedRef = useRef(false);
  const [revision, setRevision] = useState(0);
  reducedRef.current = reducedMotion;
  if (previousStateRef.current === null) previousStateRef.current = state;
  if (previousStateRef.current !== state) {
    const previous = previousStateRef.current;
    previousStateRef.current = state;
    const start = now();
    const next = planDiceMotionForPieces(
      previous,
      state,
      events,
      visiblePieces,
      start,
      reducedMotion,
    );
    motionRef.current =
      state.sequence.nextEventSequence < previous.sequence.nextEventSequence
        ? null
        : mergeDiceMotion(motionRef.current, next, start);
    plannedRef.current = motionRef.current !== null;
  }
  if (reducedMotion) motionRef.current = null;
  const bump = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    if (!plannedRef.current) return;
    plannedRef.current = false;
    bump();
  }, [bump, reducedMotion, state, visiblePieces]);
  useEffect(() => {
    const motion = motionRef.current;
    if (motion === null || reducedMotion) return;
    const timer = window.setTimeout(
      () => {
        motionRef.current = null;
        bump();
      },
      Math.max(0, motion.end - now()),
    );
    return () => window.clearTimeout(timer);
  }, [bump, reducedMotion, revision, state, visiblePieces]);
  const pending = useCallback((): boolean => {
    if (reducedRef.current) return false;
    const motion = motionRef.current;
    if (motion === null) return false;
    if (now() >= motion.end) {
      motionRef.current = null;
      return false;
    }
    return true;
  }, []);
  const finish = useCallback(() => {
    const hadMotion = motionRef.current !== null || plannedRef.current;
    motionRef.current = null;
    plannedRef.current = false;
    if (hadMotion) bump();
  }, [bump]);
  const framesAt = useCallback((time: number): DiceFrames => {
    const motion = motionRef.current;
    if (motion !== null && time >= motion.end) motionRef.current = null;
    return diceFramesAt(motion, time);
  }, []);
  const shouldAnimate = useCallback((): boolean => {
    if (reducedRef.current) return false;
    const motion = motionRef.current;
    if (motion === null) return false;
    if (now() >= motion.end) {
      motionRef.current = null;
      return false;
    }
    return true;
  }, []);
  return { framesAt, shouldAnimate, pending, finish, revision };
}
