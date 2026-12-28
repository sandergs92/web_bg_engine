import { ActionIcon, Button, Menu, Tooltip } from "@mantine/core";
import { useComputedColorScheme } from "@mantine/core";
import { IconCheck, IconCards, IconChevronDown, IconEye } from "@tabler/icons-react";
import { usesRuleRuntime } from "@web-bg/engine";
import type { GameState, PlayerView, SeatId } from "@web-bg/engine";
import { seatAvatar, seatStyle } from "./seatStyle.js";
import { perSeatValues } from "./values.js";
import styles from "./PlayScreen.module.css";

export interface SeatStripProps {
  state: GameState;
  view: PlayerView;
  viewer: SeatId;
  actor: SeatId;
  follow: boolean;
  showHelperValues: boolean;
  onViewSeat(seatId: SeatId): void;
  onFollowChange(follow: boolean): void;
}

function isHand(state: GameState, zoneId: string): boolean {
  const zone = state.zones.find((candidate) => candidate.id === zoneId);
  return state.project.zoneDefinitions.some(
    (definition) => definition.id === zone?.definitionId && definition.type === "hand",
  );
}

function handCount(state: GameState, seatId: SeatId): number {
  return state.zones
    .filter((zone) => zone.seatId === seatId && isHand(state, zone.id))
    .reduce((total, zone) => total + zone.componentIds.length, 0);
}

export function SeatStrip({
  state,
  view,
  viewer,
  actor,
  follow,
  showHelperValues,
  onViewSeat,
  onFollowChange,
}: SeatStripProps) {
  const scheme = useComputedColorScheme("light");
  const freePlay = state.pendingDecision === null && !usesRuleRuntime(state.project);
  const hasHandZone = state.zones.some((zone) => isHand(state, zone.id));
  return (
    <div className={styles.seatStrip} aria-label="Players">
      {state.seats.map((seat, index) => {
        const active = !freePlay && state.status !== "ended" && seat.id === actor;
        const viewed = seat.id === viewer;
        const values = perSeatValues(state, seat.id, view, showHelperValues);
        const valueText = values.map((value) => `${value.label}: ${value.text}`).join("; ");
        const name = seat.displayName;
        const count = handCount(state, seat.id);
        const button = (
          <Button
            key={seat.id}
            className={styles.seatChip}
            variant={active ? "filled" : "default"}
            data-active={active ? "true" : "false"}
            style={seatStyle(index, scheme)}
            onClick={() => onViewSeat(seat.id)}
          >
            <span className={styles.seatChipContent}>
              <span className={styles.seatInitial} aria-hidden="true">
                {seatAvatar(state, index)}
              </span>
              <span className={styles.seatName}>{name}</span>
              {hasHandZone ? (
                <span className={styles.seatValues} title={`${count} cards`}>
                  <IconCards size={14} aria-hidden="true" />
                  {count}
                </span>
              ) : null}
              {active ? <span className={styles.seatMarker}>to act</span> : null}
              {viewed ? <IconEye size={16} aria-label="Shown now" /> : null}
            </span>
          </Button>
        );
        return values.length === 0 ? (
          button
        ) : (
          <Tooltip key={seat.id} label={valueText} multiline>
            {button}
          </Tooltip>
        );
      })}
      {freePlay ? null : (
        <Menu position="bottom-start" withinPortal>
          <Menu.Target>
            <ActionIcon aria-label="Whose view to show" variant="subtle">
              <IconChevronDown size={16} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={follow ? <IconCheck size={16} /> : undefined}
              onClick={() => onFollowChange(!follow)}
            >
              Follow whoever&apos;s turn it is
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
    </div>
  );
}

export default SeatStrip;
