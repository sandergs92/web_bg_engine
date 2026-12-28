import { ActionIcon, Select, Tooltip } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";

import { useDesign } from "../context.js";
import { DrawFreeShapeToolIcon, DrawZoneToolIcon, SelectToolIcon } from "../icons.js";
import styles from "../DesignScreen.module.css";
import type { TableTool } from "./tools.js";

const tools: readonly {
  kind: TableTool;
  label: string;
  tooltip?: string;
  icon: typeof SelectToolIcon;
}[] = [
  {
    kind: "select",
    label: "Select (V)",
    tooltip: "Select (V). Drag a piece; Alt-drag a full-size zone, or drag a zone that is already selected.",
    icon: SelectToolIcon,
  },
  { kind: "zone", label: "Draw a zone (R)", icon: DrawZoneToolIcon },
  { kind: "free", label: "Draw a free shape (P)", icon: DrawFreeShapeToolIcon },
];

/** Table tools and the optional per-player zone-copy selector. */
export function TableBar() {
  const { project, seats, tableSeat, onTableSeatChange, tableTool, onTableToolChange } =
    useDesign();
  useHotkeys(
    [
      ["v", () => onTableToolChange("select")],
      ["r", () => onTableToolChange("zone")],
      ["p", () => onTableToolChange("free")],
    ],
    ["INPUT", "TEXTAREA", "SELECT"],
  );
  const hasPlayerZones = project.zoneDefinitions.some((zone) => zone.perSeat) && seats.length > 0;
  return (
    <div className={styles.surfaceTools}>
      <div className={styles.toolButtons}>
        {tools.map((tool) => {
          const Icon = tool.icon;
          return (
            <Tooltip key={tool.kind} label={tool.tooltip ?? tool.label}>
              <ActionIcon
                aria-label={tool.label}
                aria-pressed={tableTool === tool.kind}
                variant={tableTool === tool.kind ? "filled" : "subtle"}
                size="sm"
                onClick={() => onTableToolChange(tool.kind)}
              >
                <Icon size={16} />
              </ActionIcon>
            </Tooltip>
          );
        })}
      </div>
      {hasPlayerZones ? (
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
      ) : null}
    </div>
  );
}
