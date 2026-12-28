import { SegmentedControl } from "@mantine/core";
import type { CardSide } from "@web-bg/engine";

import { useDesign } from "../context.js";
import styles from "../DesignScreen.module.css";

/** Front and back belong to the Card faces surface bar. */
export function CardFaceBar() {
  const { cardSide, onCardSideChange } = useDesign();
  return (
    <div className={styles.surfaceTools}>
      <SegmentedControl
        aria-label="Card side"
        size="xs"
        value={cardSide}
        onChange={(value) => onCardSideChange(value as CardSide)}
        data={[
          { value: "front", label: "Front" },
          { value: "back", label: "Back" },
        ]}
      />
    </div>
  );
}
