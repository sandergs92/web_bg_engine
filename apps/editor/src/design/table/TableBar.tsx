import { Select } from "@mantine/core";

import { useDesign } from "../context.js";
import styles from "../DesignScreen.module.css";

/** Choose which seat's copies of per-player zones Design draws. */
export function TableBar() {
  const { project, seats, tableSeat, onTableSeatChange } = useDesign();
  if (!project.zoneDefinitions.some((zone) => zone.perSeat) || seats.length === 0) return null;
  return (
    <div className={styles.surfaceTools}>
      <Select
        className={styles.zoneSelect}
        aria-label="Zones shown"
        size="xs"
        value={tableSeat}
        data={seats.map((seat) => ({
          value: seat.id,
          label: `${seat.displayName}'s zones`,
        }))}
        onChange={(value) => {
          if (value !== null) onTableSeatChange(value);
        }}
      />
    </div>
  );
}
