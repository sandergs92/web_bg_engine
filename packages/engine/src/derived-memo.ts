import { immutabilityGuardEnabled } from "./immutability.js";
import type { AvailableAction } from "./core-actions.js";
import { CollectedReads } from "./read-tracker.js";
import type { ReadTracker } from "./read-tracker.js";
import type {
  ComponentRead,
  EntityId,
  EventAudience,
  GameState,
  JsonValue,
  SeatId,
} from "./types.js";

export interface DerivedMemoReads {
  zones: ReadonlySet<EntityId> | readonly EntityId[];
  directZones?: readonly EntityId[];
  components?: readonly ComponentRead[];
  events: readonly EventAudience[];
}

export interface DerivedMemoEntry {
  value: JsonValue;
  reads: DerivedMemoReads;
  eventDependent: boolean;
}

let enabled = true;

/** Internal test switch; the public engine entry point does not export it. */
export function setDerivedMemoEnabled(value: boolean): void {
  enabled = value;
}

export function derivedMemoEnabled(): boolean {
  return enabled;
}

function freezeMemoValue(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  for (const child of Object.values(value)) freezeMemoValue(child);
  Object.freeze(value);
}

function copyReads(reads: CollectedReads, guarded: boolean): DerivedMemoReads {
  // The collecting tracker is not used after a successful evaluation. Guarded
  // entries use arrays because Object.freeze does not freeze a Set's contents.
  const components = reads.components === undefined
    ? undefined
    : reads.componentReadList();
  return {
    zones: guarded ? [...reads.zones] : reads.zones,
    ...(components === undefined ? {} : {
      directZones: [...(reads.directZones ?? reads.zones)],
      components: components.map((read) => ({
        componentId: read.componentId,
        zoneId: read.zoneId,
        audience: {
          visibility: read.audience.visibility,
          viewers: [...read.audience.viewers],
        },
      })),
    }),
    events: reads.events,
  };
}

/** Values and their reads for one finished state or one expression evaluation. */
export class DerivedMemo {
  private readonly entries = new Map<string, DerivedMemoEntry>();
  private readonly actions = new Map<SeatId, AvailableAction[]>();

  get(key: string): DerivedMemoEntry | undefined {
    if (!enabled) return undefined;
    return this.entries.get(key);
  }

  getActions(seat: SeatId): AvailableAction[] | undefined {
    if (!enabled) return undefined;
    return this.actions.get(seat);
  }

  setActions(seat: SeatId, actions: AvailableAction[]): void {
    if (!enabled) return;
    // Offered moves are handed out again and again; with the guard on, a caller
    // that changes one fails at once.
    if (immutabilityGuardEnabled()) {
      for (const entry of actions) freezeMemoValue(entry.moves);
    }
    this.actions.set(seat, actions);
  }

  set(key: string, value: JsonValue, reads: CollectedReads): void {
    if (!enabled) return;
    const guarded = immutabilityGuardEnabled();
    const entry: DerivedMemoEntry = {
      value,
      reads: copyReads(reads, guarded),
      eventDependent: reads.eventDependent,
    };
    if (guarded) freezeMemoValue(entry);
    this.entries.set(key, entry);
  }

  invalidateEventDependent(): void {
    for (const [key, entry] of this.entries) {
      if (entry.eventDependent) this.entries.delete(key);
    }
  }
}

export function reportMemoReads(
  entry: DerivedMemoEntry,
  tracker: ReadTracker | undefined,
): void {
  if (tracker === undefined) return;
  const directZones = entry.reads.directZones ?? entry.reads.zones;
  for (const zoneId of directZones) tracker.zone(zoneId);
  for (const read of entry.reads.components ?? []) {
    if (tracker.component !== undefined) tracker.component(read);
    else tracker.zone(read.zoneId);
  }
  for (const event of entry.reads.events) tracker.event(event);
  // Whoever builds on a value that counts events depends on them too.
  if (entry.eventDependent) tracker.eventCount?.();
}

export function derivedMemoKey(
  derivedValueId: EntityId,
  seatId: SeatId | null,
): string {
  // The length keeps an ID that contains the separator apart from a seat.
  return seatId === null
    ? `${derivedValueId.length}:${derivedValueId}`
    : `${derivedValueId.length}:${derivedValueId}:${seatId}`;
}

const memosByState = new WeakMap<GameState, DerivedMemo>();

/** A memo is installed only at a finished-state boundary. */
export function derivedMemoForState(state: GameState): DerivedMemo {
  let memo = memosByState.get(state);
  if (memo === undefined) {
    memo = new DerivedMemo();
    memosByState.set(state, memo);
  }
  return memo;
}

export function cacheDerivedMemo(state: GameState, memo: DerivedMemo): void {
  memosByState.set(state, memo);
}

export function deleteDerivedMemo(state: GameState): void {
  memosByState.delete(state);
}
