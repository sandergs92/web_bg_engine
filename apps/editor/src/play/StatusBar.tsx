import { Text } from "@mantine/core";
import { useComputedColorScheme } from "@mantine/core";
import { usesRuleRuntime } from "@web-bg/engine";
import type { GameState, SeatId } from "@web-bg/engine";
import { seatAvatar, seatStyle } from "./seatStyle.js";
import styles from "./PlayScreen.module.css";

export interface StatusBarProps {
  state: GameState;
  viewer: SeatId;
  actor: SeatId;
  follow: boolean;
}

export function StatusBar({ state, viewer, actor, follow }: StatusBarProps) {
  const scheme = useComputedColorScheme("light");
  const ended = state.status === "ended";
  if (ended) {
    return (
      <div className={styles.statusBar} role="status" aria-live="polite">
        <Text size="sm" fw={600}>
          Game over
        </Text>
      </div>
    );
  }
  if (state.pendingDecision === null && !usesRuleRuntime(state.project)) {
    return (
      <div className={styles.statusBar} role="status" aria-live="polite">
        <Text size="sm" fw={600}>
          Free play
        </Text>
      </div>
    );
  }
  const seatIndex = Math.max(
    0,
    state.seats.findIndex((seat) => seat.id === actor),
  );
  const seat = state.seats.find((candidate) => candidate.id === actor);
  const name = seat?.displayName ?? "Player";
  const ownTurn = !follow && actor === viewer;
  const phase = state.project.phases.find((candidate) => candidate.id === state.phasePointer);
  // The bar already says whose turn it is; only a step inside the turn adds something.
  const step = phase === undefined || phase.kind === "turn" ? null : phase.name;
  return (
    <div className={styles.statusBar} role="status" aria-live="polite">
      <span className={styles.seatInitial} style={seatStyle(seatIndex, scheme)} aria-hidden="true">
        {seatAvatar(state, seatIndex)}
      </span>
      <Text className={styles.statusText} size="sm" fw={600}>
        {ownTurn ? "Your turn" : `${name}'s turn`}
      </Text>
      {step === null ? null : (
        <Text className={styles.statusText} size="sm">
          {step}
        </Text>
      )}
      <Text className={styles.statusMeta} size="xs">
        Turn {state.turn ?? 1}
      </Text>
    </div>
  );
}

export default StatusBar;
