import { useEffect, useRef } from "react";
import { Button, Paper, Text } from "@mantine/core";
import { IconMinus, IconTrophy, IconX } from "@tabler/icons-react";
import type { GameState, PlayerView, SeatResult } from "@web-bg/engine";
import styles from "./PlayScreen.module.css";

export interface SummaryProps {
  state: GameState;
  view: PlayerView;
  bottom: number;
  onHeightChange?(height: number): void;
  onNewGame(): void;
  onRestartDeal(): void;
}

function namesSentence(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "Player";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function resultWord(result: SeatResult | undefined): string {
  return result ?? "draw";
}

function headline(state: GameState, view: PlayerView): string {
  const results = state.seats.map((seat) => view.results?.[seat.id]);
  if (state.project.scoring?.shared === true) {
    if (results.every((result) => result === "win")) return "You won together";
    if (results.every((result) => result === "loss")) return "You lost together";
  }
  const winners = state.seats
    .filter((seat) => view.results?.[seat.id] === "win")
    .map((seat) => seat.displayName);
  if (winners.length === 1) return `${winners[0]} wins`;
  if (winners.length > 1) return `${namesSentence(winners)} win`;
  if (results.length > 0 && results.every((result) => result === "draw")) return "Draw";
  const first = state.seats.find((seat) => view.ranks?.[seat.id] === 1);
  if (first !== undefined) return `${first.displayName} wins`;
  return "Game over";
}

export function Summary({
  state,
  view,
  bottom,
  onHeightChange,
  onNewGame,
  onRestartDeal,
}: SummaryProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    onHeightChange?.(ref.current?.offsetHeight ?? 0);
  });
  const title = headline(state, view);
  const Icon =
    title.includes("lost") || title.includes("loss")
      ? IconX
      : title === "Draw"
        ? IconMinus
        : IconTrophy;
  const results = state.seats.map((seat) => view.results?.[seat.id]);
  const differentResults = new Set(results).size > 1;
  const reason = view.endReason;
  const showReason =
    typeof reason === "string" && reason.length > 0 && reason.toLowerCase() !== "game over";
  return (
    <Paper
      ref={ref}
      className={styles.summaryBar}
      style={{ bottom }}
      role="region"
      aria-label="Game summary"
    >
      <div className={styles.summaryHeader}>
        <Icon size={24} aria-hidden="true" />
        <Text size="lg" fw={700}>
          {title}
        </Text>
      </div>
      <div className={styles.summaryDetails}>
        {showReason ? <Text size="sm">{reason}</Text> : null}
        {differentResults
          ? state.seats.map((seat) => (
              <Text key={seat.id} size="sm">
                {seat.displayName}: {resultWord(view.results?.[seat.id])}
              </Text>
            ))
          : null}
        {state.project.scoring?.showScores === true
          ? state.seats.map((seat) => (
              <Text key={seat.id} size="sm">
                {seat.displayName}: {view.scores?.[seat.id] ?? "—"}
              </Text>
            ))
          : null}
      </div>
      <div className={styles.summaryActions}>
        <Button variant="filled" onClick={onNewGame}>
          New game
        </Button>
        <Button variant="default" onClick={onRestartDeal}>
          Restart this deal
        </Button>
      </div>
    </Paper>
  );
}

export default Summary;
