import { useEffect, useRef, useState } from "react";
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
  const stripRef = useRef<HTMLDivElement>(null);
  const nameRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const widthRef = useRef(0);
  const countRef = useRef(state.seats.length);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const element = stripRef.current;
    if (element === null) return;
    const update = () => {
      const width = window.innerWidth;
      if (width > widthRef.current) {
        widthRef.current = width;
        setCompact(false);
      } else {
        widthRef.current = width;
      }
      if (countRef.current !== state.seats.length) {
        countRef.current = state.seats.length;
        setCompact(false);
      }
      const namesOverflow = nameRefs.current
        .slice(0, state.seats.length)
        .some((name) => name !== null && name.scrollWidth > name.clientWidth + 1);
      if (namesOverflow || element.scrollWidth > element.clientWidth + 1) setCompact(true);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [state.seats, freePlay]);

  return (
    <div ref={stripRef} className={styles.seatStrip} aria-label="Players">
      {state.seats.map((seat, index) => {
        const active = !freePlay && state.status !== "ended" && seat.id === actor;
        const viewed = seat.id === viewer;
        const values = perSeatValues(state, seat.id, view, showHelperValues);
        const valueText = values.map((value) => `${value.label}: ${value.text}`).join("; ");
        const name = seat.displayName;
        const count = handCount(state, seat.id);
        const compactName = compact && !active;
        const button = (
          <Button
            key={seat.id}
            className={styles.seatChip}
            variant={active ? "filled" : "default"}
            data-active={active ? "true" : "false"}
            style={seatStyle(index, scheme)}
            aria-label={compactName ? name : undefined}
            onClick={() => onViewSeat(seat.id)}
          >
            <span className={styles.seatChipContent}>
              {compactName ? (
                <span className={`${styles.seatInitial} ${styles.seatBadge}`} aria-hidden="true">
                  {seatAvatar(state, index)}
                </span>
              ) : (
                <span className={styles.seatInitial} aria-hidden="true">
                  {seatAvatar(state, index)}
                </span>
              )}
              {compactName ? null : (
                <span
                  ref={(element) => {
                    nameRefs.current[index] = element;
                  }}
                  className={styles.seatName}
                >
                  {name}
                </span>
              )}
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
        const tooltip = compactName ? name : valueText;
        return compactName || values.length > 0 ? (
          <Tooltip key={seat.id} label={tooltip} multiline>
            {button}
          </Tooltip>
        ) : (
          button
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
