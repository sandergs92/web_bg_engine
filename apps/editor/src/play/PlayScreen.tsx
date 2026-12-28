import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Paper } from "@mantine/core";
import type { Move } from "@web-bg/engine";
import { playView } from "../playSession.js";
import type { PlaySession } from "../playSession.js";
import { moveLabel } from "../playMoves.js";
import type { DebugMoveControls } from "../shell/DebugDrawer.js";
import { tokens } from "../theme/tokens.js";
import { TableStage } from "../table/stage/TableStage.js";
import type { ScreenZone } from "../table/types.js";
import { ActionBar } from "./ActionBar.js";
import { OffTableCards } from "./OffTableCards.js";
import type { OffTableChoice } from "./OffTableCards.js";
import { SeatStrip } from "./SeatStrip.js";
import { SidePanel } from "./SidePanel.js";
import { StatusBar } from "./StatusBar.js";
import { Summary } from "./Summary.js";
import { TopDock } from "./TopDock.js";
import { usePlay } from "./usePlay.js";
import styles from "./PlayScreen.module.css";

const numberValue = (value: string): number => Number.parseFloat(value);
const gap = numberValue(tokens.spacing.s2);

export interface PlayScreenProps {
  session: PlaySession;
  onSessionChange(session: PlaySession): void;
  onNewGame(): void;
  onRestartDeal(): void;
  seeEverything?: boolean;
  showHelperValues?: boolean;
  showInternalNames?: boolean;
  renderDebugDrawer?(controls: DebugMoveControls | null): ReactNode;
}

export function PlayScreen({
  session,
  onSessionChange,
  onNewGame,
  onRestartDeal,
  seeEverything = false,
  showHelperValues = false,
  showInternalNames = false,
  renderDebugDrawer,
}: PlayScreenProps) {
  const play = usePlay({
    session,
    onSessionChange,
    seeEverything,
    showInternalNames,
  });
  const storyEvents = useMemo(
    () => (seeEverything ? session.events : playView(session, play.viewer, false).events),
    [play.viewer, seeEverything, session],
  );
  const [trayHeight, setTrayHeight] = useState(0);
  const [topDockHeight, setTopDockHeight] = useState(0);
  const [summaryHeight, setSummaryHeight] = useState(numberValue(tokens.play.actionBarHeight));
  const onTrayHeightChange = useCallback((height: number) => setTrayHeight(height), []);
  const onTopDockHeightChange = useCallback((height: number) => setTopDockHeight(height), []);
  const onSummaryHeightChange = useCallback((height: number) => setSummaryHeight(height), []);
  const ended = session.state.status === "ended" || play.playerView.status === "ended";
  const offTableChoices: OffTableChoice[] = ended
    ? []
    : play.choices.buttons.flatMap((button) =>
        button.offTable !== null && play.canSeePiece(button.offTable)
          ? [{ move: button.move, offTable: button.offTable }]
          : [],
      );
  const actionCount =
    play.choices.buttons.filter((button) => button.offTable === null).length +
    (play.choices.decline === null ? 0 : 1);
  const wrapped = actionCount > 4;
  const actionHeight = numberValue(tokens.play.actionBarHeight);
  const offTableHeight = numberValue(tokens.play.offTableHeight);
  const overflowHeight = numberValue(tokens.play.overflowHeight);
  const offTableVisible = offTableChoices.length > 0;
  const actionInset =
    (ended ? summaryHeight : actionHeight) +
    (offTableVisible ? offTableHeight + gap : 0) +
    (wrapped && !ended ? overflowHeight + gap : 0);
  const edge = numberValue(tokens.spacing.s3);
  const dockGap = trayHeight > 0 ? gap : edge;
  const dockBottom = trayHeight > 0 ? trayHeight + gap : edge;
  const offTableBottom = dockBottom + (ended ? summaryHeight : actionHeight) + gap;
  const overflowBottom = offTableBottom + (offTableVisible ? offTableHeight + gap : 0);
  const declineLabel =
    play.choices.decline === null
      ? ""
      : moveLabel(session.state, play.choices.decline, play.playerView);
  const insets = useMemo(
    () => ({
      top: Math.max(tokens.play.topInset, topDockHeight + numberValue(tokens.spacing.s3) + gap),
      right: numberValue(tokens.spacing.s4),
      bottom: actionInset + dockGap,
      left: numberValue(tokens.spacing.s4),
    }),
    [actionInset, dockGap, topDockHeight],
  );
  const labelFor = useCallback((move: Move): string | null => play.labelFor(move), [play.labelFor]);
  const trayLabel = useCallback(
    (zone: ScreenZone): string => {
      if (zone.layout.definition.type !== "hand") return zone.layout.definition.name;
      const instance = session.state.zones.find((candidate) => candidate.id === zone.layout.zoneId);
      const seat = session.state.seats.find((candidate) => candidate.id === instance?.seatId);
      if (seat === undefined) return zone.layout.definition.name;
      return !play.follow && play.viewer === seat.id ? "Your hand" : `${seat.displayName}'s hand`;
    },
    [play.follow, play.viewer, session.state],
  );

  return (
    <div className={styles.playScreen}>
      <section className={styles.tableArea} aria-label="Play table">
        <TableStage
          state={session.state}
          view={play.tableView}
          viewer={play.viewer}
          play={true}
          values={play.playerView.derivedValues ?? {}}
          insets={insets}
          trayBottom={0}
          aboveTrayInset={actionInset + dockGap}
          onTrayHeightChange={onTrayHeightChange}
          trayLabel={trayLabel}
          trayMaxWidth={tokens.play.trayMaxWidth}
          interaction={play.interaction}
          names={play.names}
          describe={play.describe}
          onPiece={play.onPiece}
          onPlace={play.onPlace}
          onDrop={play.onDrop}
          onPile={play.onPile}
          onPileDrop={play.onPileDrop}
          pileZones={play.pileZones}
          canShuffle={play.canShuffle}
          onShuffle={play.onShuffle}
          onDropError={play.onRefuse}
          onClear={play.onClear}
          targetsFor={(item) =>
            item.piece.componentId !== null
              ? (play.choices.sources.get(item.piece.componentId) ?? [])
              : (play.choices.piles.get(item.piece.zoneId) ?? []).filter(
                  (target) => target.action !== "shuffle",
                )
          }
        />
        <TopDock
          onHeightChange={onTopDockHeightChange}
          seat={
            <SeatStrip
              state={session.state}
              view={play.playerView}
              viewer={play.viewer}
              actor={play.actor}
              follow={play.follow}
              showHelperValues={showHelperValues}
              onViewSeat={play.onViewSeat}
              onFollowChange={play.onFollowChange}
            />
          }
          status={
            <StatusBar
              state={session.state}
              viewer={play.viewer}
              actor={play.actor}
              follow={play.follow}
            />
          }
        />
        {offTableVisible ? (
          <Paper
            className={styles.offTableBar}
            style={{ bottom: offTableBottom }}
            role="region"
            aria-label="Card choices"
          >
            <OffTableCards
              state={session.state}
              choices={offTableChoices}
              canSeePiece={play.canSeePiece}
              onMove={play.onMove}
            />
          </Paper>
        ) : null}
        {ended ? (
          <Summary
            state={session.state}
            view={play.playerView}
            bottom={dockBottom}
            onHeightChange={onSummaryHeightChange}
            onNewGame={onNewGame}
            onRestartDeal={onRestartDeal}
          />
        ) : (
          <ActionBar
            choices={play.choices}
            labelFor={labelFor}
            declineLabel={declineLabel}
            instruction={play.instruction}
            refusal={play.refusal}
            prompt={play.playerView.pendingDecision !== null}
            bottom={dockBottom}
            overflowBottom={overflowBottom}
            onMove={play.onMove}
          />
        )}
      </section>
      <SidePanel
        state={session.state}
        events={storyEvents}
        view={seeEverything ? null : play.playerView}
        tableView={play.playerView}
      />
      {renderDebugDrawer?.(play.debugControls)}
    </div>
  );
}

export default PlayScreen;
