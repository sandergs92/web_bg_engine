import { useEffect, useRef } from "react";
import { Button, Paper, Text, useComputedColorScheme } from "@mantine/core";
import { IconMinus, IconTrophy, IconX } from "@tabler/icons-react";
import type { GameState, PlayerView, Seat, SeatResult } from "@web-bg/engine";
import { outcomeText } from "./outcome.js";
import { seatAvatar, seatStyle } from "./seatStyle.js";
import styles from "./PlayScreen.module.css";

export interface SummaryProps {
  state: GameState;
  view: PlayerView;
  bottom: number;
  onHeightChange?(height: number): void;
  onNewGame(): void;
  onRestartDeal(): void;
}

function resultWord(result: SeatResult | undefined): string {
  return result ?? "draw";
}

/** "1st" with a win and later places with a loss say the same twice. */
function placesTellResults(
  view: PlayerView,
  seats: readonly Seat[],
  ranks: readonly number[],
): boolean {
  return seats.every((seat, index) => {
    const result = view.results?.[seat.id];
    return result === undefined || result === (ranks[index] === 1 ? "win" : "loss");
  });
}

function ordinal(rank: number): string {
  const hundred = rank % 100;
  const suffix =
    hundred >= 11 && hundred <= 13
      ? "th"
      : rank % 10 === 1
        ? "st"
        : rank % 10 === 2
          ? "nd"
          : rank % 10 === 3
            ? "rd"
            : "th";
  return `${rank}${suffix}`;
}

function rankingOrder(state: GameState, view: PlayerView): string[] {
  if (view.ranking !== undefined) return view.ranking;
  return [...state.seats]
    .sort((left, right) => {
      const leftRank = view.ranks?.[left.id] ?? Number.MAX_SAFE_INTEGER;
      const rightRank = view.ranks?.[right.id] ?? Number.MAX_SAFE_INTEGER;
      return leftRank - rightRank || state.seats.indexOf(left) - state.seats.indexOf(right);
    })
    .map((seat) => seat.id);
}

function rankedSeats(state: GameState, view: PlayerView): Seat[] {
  const order = rankingOrder(state, view);
  return [...state.seats].sort((left, right) => {
    const leftIndex = order.indexOf(left.id);
    const rightIndex = order.indexOf(right.id);
    return (
      (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) -
      (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex)
    );
  });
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
  const scheme = useComputedColorScheme("light");
  useEffect(() => {
    onHeightChange?.(ref.current?.offsetHeight ?? 0);
  });
  const title = outcomeText(state, view);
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
  const showScores = state.project.scoring?.showScores === true;
  const hasPlaces = (view.ranking?.length ?? 0) > 0 || Object.keys(view.ranks ?? {}).length > 0;
  const ranked = rankedSeats(state, view);
  const ranks = ranked.map((seat, index) => {
    const orderedIndex = rankingOrder(state, view).indexOf(seat.id);
    return view.ranks?.[seat.id] ?? (orderedIndex >= 0 ? orderedIndex + 1 : index + 1);
  });
  const showResults = differentResults && !(hasPlaces && placesTellResults(view, ranked, ranks));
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
        <div className={styles.summaryHeading}>
          <Text size="lg" fw={700}>
            {title}
          </Text>
          {showReason ? <Text size="sm">{reason}</Text> : null}
        </div>
      </div>
      <div className={styles.summaryRanking} role="list" aria-label="Places">
        {ranked.map((seat, index) => {
          const rank = ranks[index]!;
          const score = view.scores?.[seat.id];
          const seatIndex = state.seats.findIndex((candidate) => candidate.id === seat.id);
          return (
            <div className={styles.summaryEntry} role="listitem" key={seat.id}>
              {hasPlaces ? (
                <Text size="sm" className={styles.summaryPlace}>
                  {ordinal(rank)}
                </Text>
              ) : null}
              <span
                className={styles.summaryBadge}
                style={seatStyle(seatIndex, scheme)}
                aria-hidden="true"
              >
                {seatAvatar(state, seatIndex)}
              </span>
              <Text size="sm" className={styles.summaryName}>
                {seat.displayName}
              </Text>
              {hasPlaces && rank === 1 ? <IconTrophy size={16} aria-label="First place" /> : null}
              {showResults ? (
                <Text size="sm" className={styles.summaryResult}>
                  {resultWord(view.results?.[seat.id])}
                </Text>
              ) : null}
              {showScores && score !== undefined ? (
                <Text size="sm" className={styles.summaryScore}>
                  {score}
                </Text>
              ) : null}
            </div>
          );
        })}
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
