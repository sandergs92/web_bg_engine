import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { CellAddress, ZoneDefinition } from "@web-bg/engine";

import { cellName } from "../../cellNames.js";
import type { EditableCell } from "./cellEdit.js";
import { directionalEditableCell, editableCellKey } from "./cellEdit.js";
import styles from "./DesignStage.module.css";

interface CellEditProxiesProps {
  cells: readonly EditableCell[];
  definition: ZoneDefinition;
  onToggle: (cell: CellAddress) => void;
  onEnd: () => void;
}

/** Keyboard focus proxies for both present and dotted cells. */
export function CellEditProxies({ cells, definition, onToggle, onEnd }: CellEditProxiesProps) {
  const firstKey = cells[0] === undefined ? "" : editableCellKey(cells[0].cell);
  const [activeKey, setActiveKey] = useState(firstKey);
  const refs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (!cells.some((cell) => editableCellKey(cell.cell) === activeKey)) {
      setActiveKey(firstKey);
    }
  }, [activeKey, cells, firstKey]);

  function navigate(cell: CellAddress, key: string, shift: boolean): void {
    const next = directionalEditableCell(definition, cell, key, shift);
    if (next === null) return;
    const nextKey = editableCellKey(next);
    if (!cells.some((candidate) => editableCellKey(candidate.cell) === nextKey)) return;
    setActiveKey(nextKey);
    refs.current.get(nextKey)?.focus();
  }

  function keyDown(event: ReactKeyboardEvent<HTMLButtonElement>, cell: EditableCell): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onEnd();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      onToggle(cell.cell);
      return;
    }
    if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
    event.stopPropagation();
    navigate(cell.cell, event.key, event.shiftKey);
  }

  return (
    <div className={styles.cellProxies} aria-label="Cells to leave out">
      {cells.map((cell, index) => {
        const key = editableCellKey(cell.cell);
        const name = cellName(definition, cell.cell);
        return (
          <button
            key={key}
            ref={(element) => {
              if (element === null) refs.current.delete(key);
              else refs.current.set(key, element);
            }}
            type="button"
            className={styles.cellProxy}
            style={{
              left: cell.screenBox.x,
              top: cell.screenBox.y,
              width: cell.screenBox.width,
              height: cell.screenBox.height,
            }}
            tabIndex={activeKey === key ? 0 : -1}
            autoFocus={index === 0}
            aria-label={`${cell.missing ? "Bring back" : "Leave out"} ${name}`}
            aria-pressed={cell.missing}
            data-cell-edit={key}
            onClick={() => onToggle(cell.cell)}
            onFocus={() => setActiveKey(key)}
            onKeyDown={(event) => keyDown(event, cell)}
          />
        );
      })}
    </div>
  );
}
