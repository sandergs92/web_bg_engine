import { useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import type { ProxyEntry } from "./utils.js";

interface StageKeyboardOptions {
  proxies: readonly ProxyEntry[];
  proxyRefs: RefObject<(HTMLButtonElement | null)[]>;
  handleCameraKey(event: ReactKeyboardEvent<HTMLDivElement>): boolean;
  activateScene(): void;
  onEscape(): void;
}

/** Roving focus and the stage's Escape/arrow keys. */
export function useStageKeyboard({
  proxies,
  proxyRefs,
  handleCameraKey,
  activateScene,
  onEscape,
}: StageKeyboardOptions) {
  const [focused, setFocused] = useState<string | null>(null);
  const [rovingId, setRovingId] = useState<string | null>(null);

  const focusProxy = (index: number): void => {
    const entry = proxies[index];
    if (entry === undefined) return;
    setFocused(entry.item.id);
    setRovingId(entry.item.id);
    proxyRefs.current[index]?.focus();
  };
  const proxyFocus = (index: number): void => {
    activateScene();
    const entry = proxies[index];
    if (entry === undefined) return;
    setFocused(entry.item.id);
    setRovingId(entry.item.id);
  };
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (handleCameraKey(event)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onEscape();
      return;
    }
    if (!event.key.startsWith("Arrow") || proxies.length === 0) return;
    event.preventDefault();
    const current = proxies.findIndex((entry) => entry.item.id === focused);
    const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    const next = current < 0 ? 0 : (current + direction + proxies.length) % proxies.length;
    focusProxy(next);
  };
  const activeRovingId =
    rovingId !== null && proxies.some((entry) => entry.item.id === rovingId)
      ? rovingId
      : (proxies[0]?.item.id ?? null);
  return {
    focused,
    activeRovingId,
    proxyFocus,
    handleKeyDown,
    clearFocus: () => setFocused(null),
  };
}
