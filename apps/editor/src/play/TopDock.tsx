import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { tokens } from "../theme/tokens.js";
import styles from "./PlayScreen.module.css";

const gap = Number.parseFloat(tokens.spacing.s2);

/** Keep the player chips and turn status in one measured dock when they fit. */
export function TopDock({
  seat,
  status,
  onHeightChange,
}: {
  seat: ReactNode;
  status: ReactNode;
  onHeightChange?(height: number): void;
}) {
  const dockRef = useRef<HTMLDivElement>(null);
  const seatRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const [centered, setCentered] = useState(true);
  const update = useCallback(() => {
    const dock = dockRef.current;
    const seatElement = seatRef.current;
    const statusElement = statusRef.current;
    if (dock === null || seatElement === null || statusElement === null) return;
    const width = dock.clientWidth;
    const statusWidth = statusElement.offsetWidth;
    const statusLeft = (width - statusWidth) / 2;
    const fits =
      seatElement.scrollWidth + gap <= statusLeft && statusLeft + statusWidth + gap <= width;
    setCentered(fits);
    onHeightChange?.(dock.offsetHeight);
  }, [onHeightChange]);

  useEffect(() => {
    update();
  });
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    if (dockRef.current !== null) observer.observe(dockRef.current);
    if (seatRef.current !== null) observer.observe(seatRef.current);
    if (statusRef.current !== null) observer.observe(statusRef.current);
    return () => observer.disconnect();
  }, [update]);

  return (
    <div ref={dockRef} className={`${styles.topDock} ${centered ? styles.topDockCentered : ""}`}>
      <div ref={seatRef} className={styles.seatDock}>
        {seat}
      </div>
      <div ref={statusRef} className={styles.statusDock}>
        {status}
      </div>
    </div>
  );
}

export default TopDock;
