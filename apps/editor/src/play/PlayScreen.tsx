import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Paper } from "@mantine/core";
import type { Move } from "@web-bg/engine";
import type { PlaySession } from "../playSession.js";
import { moveLabel } from "../playMoves.js";
import type { DebugMoveControls } from "../shell/DebugDrawer.js";
import { tokens } from "../theme/tokens.js";
import { TableStage } from "../table/stage/TableStage.js";
import type { ScreenZone } from "../table/types.js";
import { resolvePieceKey } from "../table/pieceKeys.js";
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
  const [trayHeight, setTrayHeight] = useState(0);
  const [topDockHeight, setTopDockHeight] = useState(0);
  const [summaryHeight, setSummaryHeight] = useState(numberValue(tokens.play.actionBarHeight));
  const onTrayHeightChange = useCallback((height: number) => setTrayHeight(height), []);
  const onTopDockHeightChange = useCallback((height: number) => setTopDockHeight(height), []);
  const onSummaryHeightChange = useCallback((height: number) => setSummaryHeight(height), []);
  const ended = play.displayState.status === "ended" || play.displayPlayerView.status === "ended";
  const allOffTableChoices: OffTableChoice[] = ended
    ? []
    : play.barChoices.buttons.flatMap((button) =>
        button.offTable !== null && play.canSeePiece(button.offTable)
          ? [{ move: button.move, offTable: button.offTable }]
          : [],
      );
  const offTableChoices = allOffTableChoices.filter(
    (choice) => !play.openTopPieceIds.has(choice.offTable),
  );
  const { choiceOptions } = play.interaction;
  const lookThroughChoices = useMemo(() => {
    const result = play.choices.buttons.flatMap((button) =>
      button.offTable === null
        ? []
        : [{ move: button.move, offTable: button.offTable, label: button.label }],
    );
    // The row of a piece that is being chosen ticks it, so its own moves need buttons.
    for (const id of play.openTopPieceIds) {
      if (!choiceOptions.has(id)) continue;
      for (const { move } of play.choices.sources.get(id) ?? []) {
        result.push({ move, offTable: id, label: play.describeMove(move) });
      }
    }
    return result;
  }, [
    choiceOptions,
    play.choices.buttons,
    play.choices.sources,
    play.describeMove,
    play.openTopPieceIds,
  ]);
  const actionCount =
    play.barChoices.buttons.filter((button) => button.offTable === null).length +
    play.barSelectionButtons.length +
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
      : moveLabel(play.displayState, play.choices.decline, play.displayPlayerView);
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
    <div className={styles.playScreen} onClickCapture={play.finishMotion}>
      <section className={styles.tableArea} aria-label="Play table">
        <TableStage
          state={session.state}
          tooltipState={play.displayState}
          diceMotion={play.rollMotion}
          view={play.tableView}
          viewer={play.viewer}
          actor={play.actor}
          play={true}
          values={play.playerView.derivedValues ?? {}}
          sheetView={play.displayPlayerView}
          sheetValues={play.displayPlayerView.derivedValues ?? {}}
          insets={insets}
          trayBottom={0}
          aboveTrayInset={actionInset + dockGap}
          onTrayHeightChange={onTrayHeightChange}
          trayLabel={trayLabel}
          trayMaxWidth={tokens.play.trayMaxWidth}
          interaction={play.interaction}
          names={play.displayNames}
          describe={play.displayDescribe}
          onPiece={play.onPiece}
          onPlace={play.onPlace}
          onSheetCell={play.onSheetCell}
          onSheetActionVisibilityChange={play.onSheetActionVisibilityChange}
          onDrop={play.onDrop}
          onPile={play.onPile}
          onPileDrop={play.onPileDrop}
          pileZones={play.pileZones}
          canShuffle={play.canShuffle}
          onShuffle={play.onShuffle}
          onDropError={play.onRefuse}
          onClear={play.onClear}
          resolvePiece={(key) => resolvePieceKey(session.state, key)}
          offTableChoices={lookThroughChoices}
          canSeePiece={play.canSeePiece}
          isBackState={play.isBackState}
          openTopSources={play.choices.sources}
          onOffTableMove={play.onMove}
          targetsFor={(item) => {
            const id =
              item.piece.componentId ??
              (item.piece.choosable === true
                ? resolvePieceKey(session.state, item.piece.key)
                : null);
            return id !== null
              ? (play.choices.sources.get(id) ?? [])
              : (play.choices.piles.get(item.piece.zoneId) ?? []).filter(
                  (target) => target.action !== "shuffle",
                );
          }}
        />
        <TopDock
          onHeightChange={onTopDockHeightChange}
          seat={
            <SeatStrip
              state={play.displayState}
              view={play.displayPlayerView}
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
              state={play.displayState}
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
            state={play.displayState}
            view={play.displayPlayerView}
            bottom={dockBottom}
            onHeightChange={onSummaryHeightChange}
            onNewGame={onNewGame}
            onRestartDeal={onRestartDeal}
          />
        ) : (
          <ActionBar
            choices={play.barChoices}
            selections={play.barSelectionButtons}
            labelFor={labelFor}
            declineLabel={declineLabel}
            instruction={play.displayInstruction}
            refusal={play.refusal}
            prompt={play.displayPlayerView.pendingDecision !== null}
            bottom={dockBottom}
            overflowBottom={overflowBottom}
            onMove={play.onMove}
            onActivateSelection={play.onActivateSelection}
          />
        )}
      </section>
      <SidePanel
        state={play.displayState}
        events={play.displayEvents}
        view={seeEverything ? null : play.displayPlayerView}
        tableView={play.displayPlayerView}
      />
      {renderDebugDrawer?.(play.debugControls)}
    </div>
  );
}

export default PlayScreen;
