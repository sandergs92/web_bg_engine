import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from "react";
import { ActionIcon, Button, SegmentedControl, Text, TextInput } from "@mantine/core";
import type { ComponentType, EntityId } from "@web-bg/engine";

import { useDesign } from "../context.js";
import { addAttribute, addPiece } from "../edits/index.js";
import { PiecePicture } from "../PiecePicture.js";
import { PlusIcon } from "../icons.js";
import { defaultPieceName } from "../tree/actions.js";
import { sheetColumns } from "./columns.js";
import type { SheetColumn } from "./columns.js";
import styles from "./Sheet.module.css";

const ROW_HEIGHT = 40;
const PICTURE_SIZE = 36;
const HEADER_HEIGHT = 40;
const ADD_ROW_HEIGHT = 40;
const NAME_WIDTH = 220;
const ADD_COLUMN_WIDTH = 40;
const KINDS: readonly ComponentType[] = ["card", "token", "die", "board"];
const KIND_LABELS: Record<ComponentType, string> = {
  card: "Cards",
  token: "Tokens",
  die: "Dice",
  board: "Boards",
};
const SINGULAR_LABELS: Record<ComponentType, string> = {
  card: "card",
  token: "token",
  die: "die",
  board: "board",
};

interface Position {
  row: number;
  column: number;
}

interface Editing {
  position: Position;
  initialValue: string;
  session: number;
}

function isKind(value: string): value is ComponentType {
  return KINDS.includes(value as ComponentType);
}

function columnWidth(column: SheetColumn): number {
  if (column.kind === "name") return NAME_WIDTH;
  if (column.kind === "copies") return 80;
  if (column.kind === "starts") return 180;
  if (column.kind === "face") return 150;
  if (column.kind === "text") return 220;
  return 140;
}

function rowRange(anchor: Position, active: Position): { first: number; last: number } {
  return {
    first: Math.min(anchor.row, active.row),
    last: Math.max(anchor.row, active.row),
  };
}

function cellKey(position: Position): string {
  return `${position.row}:${position.column}`;
}

function CellEditor({
  column,
  row,
  columnIndex,
  rowCount,
  columnCount,
  initialValue,
  onCommit,
  onCancel,
}: {
  column: SheetColumn;
  row: number;
  columnIndex: number;
  rowCount: number;
  columnCount: number;
  initialValue: string;
  onCommit: (text: string, destination?: Position) => string | null;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const skipBlur = useRef(false);
  const [draft, setDraft] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  function commit(destination?: Position): void {
    if (skipBlur.current) return;
    skipBlur.current = true;
    const message = onCommit(draft, destination);
    if (message !== null) {
      setError(message);
      skipBlur.current = false;
    }
  }

  function keyDown(event: ReactKeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      skipBlur.current = true;
      onCancel();
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      commit({ row: row + 1, column: columnIndex });
    } else if (event.key === "Tab") {
      const nextColumn = columnIndex + (event.shiftKey ? -1 : 1);
      const destination =
        nextColumn < 0
          ? { row: row - 1, column: columnCount - 1 }
          : nextColumn >= columnCount
            ? { row: row + 1, column: 0 }
            : { row, column: nextColumn };
      if (destination.row < 0 || destination.row >= rowCount) return;
      event.preventDefault();
      event.stopPropagation();
      commit(destination);
    } else {
      event.stopPropagation();
    }
  }

  return (
    <TextInput
      ref={inputRef}
      className={styles.cellEditor}
      aria-label={`${column.name}, row ${row + 1}`}
      value={draft}
      error={error ?? undefined}
      inputMode={column.attributeType === "number" || column.kind === "copies" ? "decimal" : "text"}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        setError(null);
      }}
      onKeyDown={keyDown}
      onBlur={() => commit()}
    />
  );
}

function SheetCell({
  column,
  row,
  columnIndex,
  rowCount,
  columnCount,
  piece,
  value,
  active,
  selected,
  editing,
  onActivate,
  onKeyDown,
  onCommit,
  onCancel,
  cellRef,
}: {
  column: SheetColumn;
  row: number;
  columnIndex: number;
  rowCount: number;
  columnCount: number;
  piece: Parameters<SheetColumn["read"]>[2];
  value: string;
  active: boolean;
  selected: boolean;
  editing: Editing | null;
  onActivate: (position: Position, shift: boolean) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>, position: Position) => void;
  onCommit: (text: string, destination?: Position) => string | null;
  onCancel: () => void;
  cellRef: (element: HTMLDivElement | null) => void;
}) {
  const { project, scheme, select } = useDesign();
  const position = { row, column: columnIndex };
  const label = `${column.name}, row ${row + 1}: ${value}`;

  function doubleClick(): void {
    if (column.kind !== "name" || piece.type !== "card") return;
    const appearance = piece.appearance;
    if (appearance?.kind !== "card") return;
    const face = (project.cardLayouts ?? []).find(
      (candidate) => candidate.id === appearance.front.layoutId,
    );
    if (face === undefined) return;
    select({ kind: "cardFace", id: face.id });
  }

  return (
    <div
      ref={cellRef}
      role="gridcell"
      aria-colindex={columnIndex + 1}
      aria-label={label}
      aria-selected={selected}
      data-row-index={row}
      data-column-index={columnIndex}
      data-cell-active={active || undefined}
      className={`${styles.cell} ${column.kind === "name" ? styles.nameCell : ""} ${
        active ? styles.activeCell : ""
      } ${selected ? styles.selectedCell : ""}`}
      tabIndex={active && editing === null ? 0 : -1}
      onClick={(event) => onActivate(position, event.shiftKey)}
      onDoubleClick={doubleClick}
      onKeyDown={(event) => onKeyDown(event, position)}
    >
      {editing ? (
        <CellEditor
          key={`${piece.id}:${column.id}:${editing.session}`}
          column={column}
          row={row}
          columnIndex={columnIndex}
          rowCount={rowCount}
          columnCount={columnCount}
          initialValue={editing.initialValue}
          onCommit={onCommit}
          onCancel={onCancel}
        />
      ) : column.kind === "name" ? (
        <>
          <span className={styles.picture}>
            <PiecePicture
              definition={piece}
              project={project}
              scheme={scheme}
              size={PICTURE_SIZE}
            />
          </span>
          <Text component="span" size="sm" truncate className={styles.nameText} title={value}>
            {value}
          </Text>
        </>
      ) : (
        <Text component="span" size="sm" truncate className={styles.cellText} title={value}>
          {value}
        </Text>
      )}
    </div>
  );
}

export function Sheet() {
  const { project, layoutId, seats, selection, select, edit, endEdit } = useDesign();
  const firstSelected =
    selection.kind === "pieces"
      ? project.componentDefinitions.find((piece) => piece.id === selection.ids[0])
      : undefined;
  const [kind, setKind] = useState<ComponentType>(firstSelected?.type ?? "card");
  const [active, setActive] = useState<Position>({ row: 0, column: 0 });
  const [anchor, setAnchor] = useState<Position>({ row: 0, column: 0 });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [session, setSession] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef(new Map<string, HTMLDivElement>());
  const focusRequested = useRef(false);

  const pieces = useMemo(
    () => project.componentDefinitions.filter((piece) => piece.type === kind),
    [project.componentDefinitions, kind],
  );
  const columns = useMemo(() => sheetColumns(project, kind, seats), [project, kind, seats]);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        KINDS.map((candidate) => [
          candidate,
          project.componentDefinitions.filter((piece) => piece.type === candidate).length,
        ]),
      ) as Record<ComponentType, number>,
    [project.componentDefinitions],
  );

  useEffect(() => {
    const element = scrollRef.current;
    if (element === null) return;
    const update = () => setViewportHeight(element.clientHeight || 600);
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (firstSelected === undefined || firstSelected.type === kind) return;
    const row = Math.max(
      0,
      project.componentDefinitions
        .filter((piece) => piece.type === firstSelected.type)
        .findIndex((piece) => piece.id === firstSelected.id),
    );
    setKind(firstSelected.type);
    setActive({ row, column: 0 });
    setAnchor({ row, column: 0 });
    setEditing(null);
  }, [firstSelected, kind, project.componentDefinitions]);

  useEffect(() => {
    if (
      firstSelected === undefined ||
      selection.kind !== "pieces" ||
      selection.ids.length !== 1 ||
      firstSelected.type !== kind
    ) {
      return;
    }
    const row = pieces.findIndex((piece) => piece.id === firstSelected.id);
    if (row < 0 || (active.row === row && anchor.row === row)) return;
    setActive({ row, column: active.column });
    setAnchor({ row, column: active.column });
    setEditing(null);
  }, [active.column, active.row, anchor.row, firstSelected, kind, pieces, selection]);

  useEffect(() => {
    if (active.row >= pieces.length && pieces.length > 0) {
      const next = { row: pieces.length - 1, column: Math.min(active.column, columns.length - 1) };
      setActive(next);
      setAnchor(next);
    }
    if (active.column >= columns.length && columns.length > 0) {
      const next = { row: Math.min(active.row, pieces.length - 1), column: columns.length - 1 };
      setActive(next);
      setAnchor(next);
    }
  }, [active, pieces.length, columns.length]);

  useEffect(() => {
    if (!focusRequested.current) return;
    const element = cellRefs.current.get(cellKey(active));
    if (element === undefined) {
      scrollToPosition(active);
      return;
    }
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "nearest", inline: "nearest" });
    focusRequested.current = false;
  }, [active, columns, editing, pieces, scrollTop]);

  const selectedRows = new Set(
    selection.kind === "pieces"
      ? pieces.flatMap((piece, index) => (selection.ids.includes(piece.id) ? [index] : []))
      : [],
  );
  const gridTemplate = [
    ...columns.map((column) => `${columnWidth(column)}px`),
    `${ADD_COLUMN_WIDTH}px`,
  ].join(" ");
  const totalWidth = columns.reduce(
    (total, column) => total + columnWidth(column),
    ADD_COLUMN_WIDTH,
  );
  const contentHeight = HEADER_HEIGHT + pieces.length * ROW_HEIGHT + ADD_ROW_HEIGHT;
  const firstVisible = Math.max(0, Math.floor(Math.max(0, scrollTop - HEADER_HEIGHT) / ROW_HEIGHT));
  const visibleCount = Math.max(
    1,
    Math.ceil(Math.max(1, viewportHeight - HEADER_HEIGHT) / ROW_HEIGHT) + 1,
  );
  const visiblePieces = pieces
    .slice(firstVisible, firstVisible + visibleCount)
    .map((piece, index) => ({ piece, row: firstVisible + index }));

  function selectRows(first: number, last: number): void {
    const ids = pieces.slice(first, last + 1).map((piece) => piece.id);
    if (ids.length > 0) select({ kind: "pieces", ids });
  }

  function scrollToPosition(position: Position): void {
    const element = scrollRef.current;
    if (element === null) return;
    const top = HEADER_HEIGHT + position.row * ROW_HEIGHT;
    const bottom = top + ROW_HEIGHT;
    const visibleTop = element.scrollTop + HEADER_HEIGHT;
    const visibleBottom = element.scrollTop + element.clientHeight;
    let nextTop = element.scrollTop;
    if (top < visibleTop) nextTop = top - HEADER_HEIGHT;
    else if (bottom > visibleBottom) nextTop = bottom - element.clientHeight;
    const left = columns
      .slice(0, position.column)
      .reduce((total, column) => total + columnWidth(column), 0);
    const right = left + columnWidth(columns[position.column] ?? columns[0]!);
    const stickyWidth = position.column === 0 ? 0 : NAME_WIDTH;
    const visibleLeft = element.scrollLeft + stickyWidth;
    const visibleRight = element.scrollLeft + element.clientWidth;
    let nextLeft = element.scrollLeft;
    if (left < visibleLeft) nextLeft = left - stickyWidth;
    else if (right > visibleRight) nextLeft = right - element.clientWidth;
    nextTop = Math.max(0, nextTop);
    nextLeft = Math.max(0, nextLeft);
    if (nextTop !== element.scrollTop) {
      element.scrollTop = nextTop;
      setScrollTop(nextTop);
    }
    if (nextLeft !== element.scrollLeft) element.scrollLeft = nextLeft;
  }

  function moveTo(next: Position, extend = false): void {
    if (pieces.length === 0 || columns.length === 0) return;
    const row = Math.max(0, Math.min(pieces.length - 1, next.row));
    const column = Math.max(0, Math.min(columns.length - 1, next.column));
    const destination = { row, column };
    scrollToPosition(destination);
    setActive(destination);
    if (!extend) setAnchor(destination);
    const selected = extend ? rowRange(anchor, destination) : { first: row, last: row };
    selectRows(selected.first, selected.last);
    focusRequested.current = true;
  }

  function activate(position: Position, shift: boolean): void {
    if (shift) {
      moveTo(position, true);
      return;
    }
    setActive(position);
    setAnchor(position);
    selectRows(position.row, position.row);
    focusRequested.current = true;
  }

  function cancelEdit(): void {
    if (editing !== null) {
      setActive(editing.position);
      focusRequested.current = true;
    }
    setEditing(null);
  }

  function beginEdit(position: Position, initialValue?: string): void {
    const piece = pieces[position.row];
    const column = columns[position.column];
    if (piece === undefined || column === undefined) return;
    setActive(position);
    setAnchor(position);
    selectRows(position.row, position.row);
    const value = initialValue ?? column.read(project, layoutId, piece);
    const nextSession = session + 1;
    setSession(nextSession);
    setEditing({ position, initialValue: value, session: nextSession });
  }

  function commit(position: Position, text: string, destination?: Position): string | null {
    const piece = pieces[position.row];
    const column = columns[position.column];
    if (piece === undefined || column === undefined) return "Choose one cell to edit.";
    const message = edit((current) => column.write(current, layoutId, piece.id, text));
    if (message !== null) return message;
    endEdit();
    setEditing(null);
    if (destination !== undefined) {
      let row = destination.row;
      let columnIndex = destination.column;
      if (columnIndex < 0) {
        row -= 1;
        columnIndex = columns.length - 1;
      } else if (columnIndex >= columns.length) {
        row += 1;
        columnIndex = 0;
      }
      moveTo({ row, column: columnIndex });
    }
    return null;
  }

  function cellKeyDown(event: ReactKeyboardEvent<HTMLDivElement>, position: Position): void {
    const key = event.key;
    if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      const row = position.row + (key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0);
      const column = position.column + (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0);
      moveTo({ row, column }, event.shiftKey);
    } else if (key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      beginEdit(position);
    } else if (key === "Tab") {
      const column = position.column + (event.shiftKey ? -1 : 1);
      const row = position.row + (column < 0 ? -1 : column >= columns.length ? 1 : 0);
      if (row < 0 || row >= pieces.length) return;
      event.preventDefault();
      event.stopPropagation();
      moveTo({
        row,
        column: column < 0 ? columns.length - 1 : column >= columns.length ? 0 : column,
      });
    } else if (key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setEditing(null);
    } else if (key === "Delete") {
      event.preventDefault();
      event.stopPropagation();
      commit(position, "");
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      beginEdit(position, key);
    }
  }

  function chooseKind(next: ComponentType): void {
    setKind(next);
    setActive({ row: 0, column: 0 });
    setAnchor({ row: 0, column: 0 });
    setEditing(null);
    const first = project.componentDefinitions.find((piece) => piece.type === next);
    select(first === undefined ? { kind: "project" } : { kind: "pieces", ids: [first.id] });
  }

  function addPieceRow(): void {
    let id: EntityId | null = null;
    const message = edit((current) => {
      const next = addPiece(current, kind, defaultPieceName(current, kind));
      id = next.componentDefinitions.at(-1)?.id ?? null;
      return next;
    });
    if (message === null && id !== null) {
      select({ kind: "pieces", ids: [id] });
      setActive({ row: pieces.length, column: 0 });
      setAnchor({ row: pieces.length, column: 0 });
      focusRequested.current = true;
    }
  }

  function addColumn(): void {
    if (pieces.length === 0) return;
    const names = new Set(
      columns.filter((column) => column.kind === "attribute").map((column) => column.name),
    );
    let number = 1;
    while (names.has(`Column ${number}`)) number += 1;
    const message = edit((current) => addAttribute(current, kind, `Column ${number}`, "string"));
    if (message === null) {
      setActive({ row: 0, column: columns.length });
      setAnchor({ row: 0, column: columns.length });
      focusRequested.current = true;
    }
  }

  const rowStyle = (row: number): CSSProperties => ({
    gridTemplateColumns: gridTemplate,
    top: HEADER_HEIGHT + row * ROW_HEIGHT,
    height: ROW_HEIGHT,
  });

  return (
    <section className={styles.sheet} aria-label="Pieces sheet">
      <div className={styles.toolbar}>
        <SegmentedControl
          aria-label="Piece kind"
          value={kind}
          data={KINDS.map((candidate) => ({
            value: candidate,
            label: `${KIND_LABELS[candidate]} (${counts[candidate]})`,
          }))}
          onChange={(value) => {
            if (isKind(value)) chooseKind(value);
          }}
        />
      </div>
      <div
        ref={scrollRef}
        className={styles.scroll}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div
          role="grid"
          aria-label="Pieces"
          aria-multiselectable="true"
          aria-rowcount={pieces.length + 2}
          aria-colcount={columns.length + 1}
          className={styles.grid}
          style={{ width: totalWidth, minWidth: "100%", height: contentHeight }}
        >
          <div
            role="row"
            aria-rowindex={1}
            className={styles.headerRow}
            style={{ gridTemplateColumns: gridTemplate, height: HEADER_HEIGHT }}
          >
            {columns.map((column, index) => (
              <div
                role="columnheader"
                aria-colindex={index + 1}
                className={`${styles.headerCell} ${index === 0 ? styles.stickyColumn : ""}`}
                key={column.id}
              >
                <Text size="sm" fw={600} truncate>
                  {column.name}
                </Text>
              </div>
            ))}
            <div
              role="columnheader"
              aria-colindex={columns.length + 1}
              className={styles.addColumnCell}
            >
              <ActionIcon
                aria-label="Add column"
                tabIndex={-1}
                variant="subtle"
                size="sm"
                disabled={pieces.length === 0}
                onClick={addColumn}
              >
                <PlusIcon size={16} />
              </ActionIcon>
            </div>
          </div>
          {visiblePieces.map(({ piece, row }) => (
            <div
              role="row"
              aria-rowindex={row + 2}
              data-row-index={row}
              className={styles.bodyRow}
              style={rowStyle(row)}
              key={piece.id}
            >
              {columns.map((column, columnIndex) => {
                const position = { row, column: columnIndex };
                const value = column.read(project, layoutId, piece);
                const isEditing =
                  editing?.position.row === row && editing.position.column === columnIndex
                    ? editing
                    : null;
                return (
                  <SheetCell
                    key={column.id}
                    column={column}
                    row={row}
                    columnIndex={columnIndex}
                    rowCount={pieces.length}
                    columnCount={columns.length}
                    piece={piece}
                    value={value}
                    active={active.row === row && active.column === columnIndex}
                    selected={selectedRows.has(row)}
                    editing={isEditing}
                    onActivate={activate}
                    onKeyDown={cellKeyDown}
                    onCommit={(text, destination) => commit(position, text, destination)}
                    onCancel={cancelEdit}
                    cellRef={(element) => {
                      const key = cellKey(position);
                      if (element === null) cellRefs.current.delete(key);
                      else cellRefs.current.set(key, element);
                    }}
                  />
                );
              })}
              <div
                role="gridcell"
                aria-colindex={columns.length + 1}
                className={styles.emptyCell}
              />
            </div>
          ))}
          <div
            role="row"
            aria-rowindex={pieces.length + 2}
            className={styles.addRow}
            style={{ gridTemplateColumns: gridTemplate, top: contentHeight - ADD_ROW_HEIGHT }}
          >
            <div role="gridcell" aria-colindex={1} className={styles.addPieceCell}>
              <Button
                tabIndex={-1}
                variant="subtle"
                leftSection={<PlusIcon size={16} />}
                onClick={addPieceRow}
              >
                Add {SINGULAR_LABELS[kind]}
              </Button>
            </div>
            {columns.slice(1).map((column, index) => (
              <div
                role="gridcell"
                aria-colindex={index + 2}
                className={styles.emptyCell}
                key={column.id}
              />
            ))}
            <div role="gridcell" aria-colindex={columns.length + 1} className={styles.emptyCell} />
          </div>
        </div>
      </div>
    </section>
  );
}
