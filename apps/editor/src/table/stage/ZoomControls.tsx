import { ActionIcon, Button, Tooltip } from "@mantine/core";
import { IconMaximize, IconMinus, IconPlus } from "@tabler/icons-react";
import styles from "./TableStage.module.css";

interface ZoomControlsProps {
  percentage: number;
  bottom: number;
  onZoomOut(): void;
  onReset(): void;
  onZoomIn(): void;
}

export function ZoomControls({
  percentage,
  bottom,
  onZoomOut,
  onReset,
  onZoomIn,
}: ZoomControlsProps) {
  return (
    <ActionIcon.Group className={styles.zoomControls} style={{ bottom }}>
      <Tooltip label="Zoom out">
        <ActionIcon aria-label="Zoom out" variant="default" onClick={onZoomOut}>
          <IconMinus size={18} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label="Reset to 100%">
        <Button
          aria-label={`${percentage}%`}
          variant="default"
          size="compact-sm"
          className={styles.percentage}
          onClick={onReset}
        >
          {percentage}%
        </Button>
      </Tooltip>
      <Tooltip label="Zoom in">
        <ActionIcon aria-label="Zoom in" variant="default" onClick={onZoomIn}>
          <IconPlus size={18} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label="Fit table">
        <ActionIcon aria-label="Fit" variant="default" onClick={onReset}>
          <IconMaximize size={18} />
        </ActionIcon>
      </Tooltip>
    </ActionIcon.Group>
  );
}
