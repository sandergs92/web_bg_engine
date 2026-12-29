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
}

function choiceFor(
  entry: ProxyEntry,
  options: StageProxiesProps["choiceOptions"],
): { label: string; checked: boolean } | undefined {
  if (entry.item.kind !== "piece" || entry.item.piece.componentId === null) return undefined;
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
          role={choiceFor(entry, choiceOptions) === undefined ? undefined : "checkbox"}
          aria-checked={choiceFor(entry, choiceOptions)?.checked}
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
