import type { RefObject } from "react";
import type { EntityId } from "@web-bg/engine";
import type { SceneItem } from "../types.js";
import styles from "./TableStage.module.css";
import type { ProxyEntry } from "./utils.js";

interface StageProxiesProps {
  proxies: readonly ProxyEntry[];
  proxyRefs: RefObject<(HTMLButtonElement | null)[]>;
  activeRovingId: string | null;
  onFocus(index: number): void;
  onActivate(item: SceneItem): void;
  onShuffle?(item: SceneItem): void;
  choiceOptions?: ReadonlyMap<EntityId, { label: string; checked: boolean }> | undefined;
  resolvePiece?(key: string): EntityId | null;
}

function choiceFor(
  entry: ProxyEntry,
  options: StageProxiesProps["choiceOptions"],
  resolvePiece?: (key: string) => EntityId | null,
): { label: string; checked: boolean } | undefined {
  if (entry.item.kind !== "piece") return undefined;
  const pile = entry.item.piece.pile;
  if (entry.item.piece.pileTop === true && pile !== undefined && options !== undefined) {
    const candidates = pile.members.filter((key) =>
      options.has(resolvePiece?.(key) ?? key),
    );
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

/** Transparent buttons over the final scene, never over the animated scene. */
export function StageProxies({
  proxies,
  proxyRefs,
  activeRovingId,
  onFocus,
  onActivate,
  onShuffle,
  choiceOptions,
  resolvePiece,
}: StageProxiesProps) {
  return (
    <>
      {proxies.map((entry, index) => (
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
          aria-label={entry.description}
          role={choiceFor(entry, choiceOptions, resolvePiece) === undefined ? undefined : "checkbox"}
          aria-checked={choiceFor(entry, choiceOptions, resolvePiece)?.checked}
          tabIndex={entry.item.id === activeRovingId ? 0 : -1}
          onFocus={() => onFocus(index)}
          onClick={() => onActivate(entry.item)}
          onKeyDown={(event) => {
            if (event.key.toLowerCase() === "s" && onShuffle !== undefined) {
              event.preventDefault();
              event.stopPropagation();
              onShuffle(entry.item);
              return;
            }
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onActivate(entry.item);
            }
          }}
        />
      ))}
    </>
  );
}
