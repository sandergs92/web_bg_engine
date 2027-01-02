import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { Button, Popover, Stack, Text } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import type {
  CardFace,
  ComponentDefinition,
  ComponentInstance,
  EntityId,
  GameState,
  Move,
} from "@web-bg/engine";
import type { SceneItem } from "../types.js";
import styles from "./TableStage.module.css";
import { OpenTopPiecePicture } from "./OpenTopCardPicture.js";
import type { ProxyEntry } from "./utils.js";

export interface OpenTopPiece {
  key: string;
  name: string;
  component: ComponentInstance;
  definition: ComponentDefinition;
  back: CardFace | null;
  side: "front" | "back";
  moves?: readonly { label: string; move: Move }[];
  /** Select the piece first, then its destination on the table. */
  select?: boolean;
  /** Set while the player chooses several pieces: a click ticks this one or takes it back. */
  checked?: boolean;
}

export interface OpenTopPile {
  name: string;
  title: string;
  pieces: readonly OpenTopPiece[];
}

function OpenTopTitle({ text, focus }: { text: string; focus: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <Text ref={ref} tabIndex={-1} size="sm" fw={600}>
      {text}
    </Text>
  );
}

interface StageProxiesProps {
  state: GameState;
  proxies: readonly ProxyEntry[];
  proxyRefs: RefObject<(HTMLButtonElement | null)[]>;
  activeRovingId: string | null;
  onFocus(index: number): void;
  onActivate(item: SceneItem): void;
  onShuffle?(item: SceneItem): void;
  choiceOptions?: ReadonlyMap<EntityId, { label: string; checked: boolean }> | undefined;
  resolvePiece?(key: string): EntityId | null;
  openTopPiles?: ReadonlyMap<EntityId, OpenTopPile> | undefined;
  openTopZone?: EntityId | null;
  onLookThrough?(zoneId: EntityId | null): void;
  onOffTableMove?(move: Move): void;
  onSelectPiece?(id: EntityId): void;
}

function choiceFor(
  entry: ProxyEntry,
  options: StageProxiesProps["choiceOptions"],
  resolvePiece?: (key: string) => EntityId | null,
): { label: string; checked: boolean } | undefined {
  if (entry.item.kind !== "piece") return undefined;
  const pile = entry.item.piece.pile;
  if (entry.item.piece.pileTop === true && pile !== undefined && options !== undefined) {
    const candidates = pile.members.filter((key) => options.has(resolvePiece?.(key) ?? key));
    const first = candidates[0];
    if (first !== undefined) {
      return {
        label: options.get(resolvePiece?.(first) ?? first)?.label ?? "Choose",
        checked: candidates.some(
          (key) => options.get(resolvePiece?.(key) ?? key)?.checked === true,
        ),
      };
    }
  }
  if (entry.item.piece.componentId === null) {
    const id = resolvePiece?.(entry.item.piece.key);
    return id === null || id === undefined ? undefined : options?.get(id);
  }
  return options?.get(entry.item.piece.componentId);
}

function openTopFor(
  item: SceneItem,
  piles: StageProxiesProps["openTopPiles"],
): OpenTopPile | undefined {
  if (item.kind === "piece") return piles?.get(item.piece.zoneId);
  return undefined;
}

function OpenTopRowContent({
  state,
  piece,
  top,
}: {
  state: GameState;
  piece: OpenTopPiece;
  top: boolean;
}) {
  return (
    <span className={styles.openTopRow}>
      <OpenTopPiecePicture
        state={state}
        component={piece.component}
        definition={piece.definition}
        back={piece.back}
        side={piece.side}
      />
      <span className={styles.openTopName} data-open-top-name>
        {piece.name}
      </span>
      <span className={styles.openTopMarker} data-open-top-marker>
        {piece.checked === true ? <IconCheck size={16} aria-hidden="true" /> : null}
        {top ? " · Top" : ""}
      </span>
    </span>
  );
}

/** Transparent buttons over the final scene, never over the animated scene. */
export function StageProxies({
  state,
  proxies,
  proxyRefs,
  activeRovingId,
  onFocus,
  onActivate,
  onShuffle,
  choiceOptions,
  resolvePiece,
  openTopPiles,
  openTopZone = null,
  onLookThrough,
  onOffTableMove,
  onSelectPiece,
}: StageProxiesProps) {
  return (
    <>
      {proxies.map((entry, index) => {
        const openTop = openTopFor(entry.item, openTopPiles);
        const zoneId =
          entry.item.kind === "piece"
            ? entry.item.piece.zoneId
            : entry.item.kind === "zone"
              ? entry.item.zoneId
              : null;
        const choice = choiceFor(entry, choiceOptions, resolvePiece);
        const button = (
          <button
            key={entry.item.id}
            ref={(element) => {
              proxyRefs.current[index] = element;
            }}
            type="button"
            data-table-proxy="true"
            className={styles.proxy}
            style={{
              left: entry.box.x,
              top: entry.box.y,
              width: entry.box.width,
              height: entry.box.height,
            }}
            aria-label={openTop === undefined ? entry.description : `Look through ${openTop.name}`}
            role={openTop === undefined && choice !== undefined ? "checkbox" : undefined}
            aria-checked={openTop === undefined ? choice?.checked : undefined}
            tabIndex={entry.item.id === activeRovingId ? 0 : -1}
            onFocus={() => onFocus(index)}
            onClick={() => {
              if (openTop !== undefined && zoneId !== null) {
                onLookThrough?.(zoneId);
              } else {
                onActivate(entry.item);
              }
            }}
            onKeyDown={(event) => {
              if (event.key.toLowerCase() === "s" && onShuffle !== undefined) {
                event.preventDefault();
                event.stopPropagation();
                onShuffle(entry.item);
                return;
              }
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                if (openTop !== undefined && zoneId !== null) {
                  onLookThrough?.(zoneId);
                } else {
                  onActivate(entry.item);
                }
              }
            }}
          />
        );
        if (openTop === undefined || zoneId === null) {
          return button;
        }
        const firstChoice = openTop.pieces.findIndex(
          (candidate) => (candidate.moves?.length ?? 0) > 0 || candidate.select === true,
        );
        return (
          <Popover
            key={entry.item.id}
            opened={openTopZone === zoneId}
            onChange={(opened) => onLookThrough?.(opened ? zoneId : null)}
            position="top"
            returnFocus
            trapFocus
            withinPortal
          >
            <Popover.Target>{button}</Popover.Target>
            <Popover.Dropdown>
              <OpenTopTitle
                text={openTop.title}
                focus={openTopZone === zoneId && firstChoice < 0}
              />
              <Stack gap="xs" role="list" aria-label={`${openTop.name}, newest first`}>
                {openTop.pieces.length === 0 ? (
                  <Text size="sm">Empty pile</Text>
                ) : (
                  openTop.pieces.map((piece, pieceIndex) => {
                    const moves = piece.moves ?? [];
                    const selectable = piece.select === true;
                    return (
                      <div
                        key={piece.key}
                        role="listitem"
                        className={`${styles.openTopRowItem} ${
                          moves.length > 0 ? styles.openTopRowItemWithMoves : ""
                        }`}
                      >
                        {selectable ? (
                          <Button
                            size="xs"
                            variant="default"
                            className={styles.openTopRowButton}
                            autoFocus={pieceIndex === firstChoice}
                            {...(piece.checked === undefined
                              ? {}
                              : { role: "checkbox", "aria-checked": piece.checked })}
                            onClick={() => {
                              onSelectPiece?.(piece.key);
                              if (piece.checked === undefined) onLookThrough?.(null);
                            }}
                          >
                            <OpenTopRowContent state={state} piece={piece} top={pieceIndex === 0} />
                          </Button>
                        ) : (
                          <OpenTopRowContent state={state} piece={piece} top={pieceIndex === 0} />
                        )}
                        {moves.length > 0 ? (
                          <div className={styles.openTopMoves}>
                            {moves.map((move, moveIndex) => (
                              <Button
                                key={moveIndex}
                                size="xs"
                                variant="default"
                                className={styles.openTopMoveButton}
                                autoFocus={
                                  !selectable && pieceIndex === firstChoice && moveIndex === 0
                                }
                                onClick={() => {
                                  onOffTableMove?.(move.move);
                                  onLookThrough?.(null);
                                }}
                              >
                                {move.label}
                              </Button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </Stack>
            </Popover.Dropdown>
          </Popover>
        );
      })}
    </>
  );
}
