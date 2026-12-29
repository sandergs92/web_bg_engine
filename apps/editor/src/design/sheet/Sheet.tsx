import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ClipboardEvent as ReactClipboardEvent,
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from "react";
import {
  ActionIcon,
  Alert,
  Button,
  Popover,
  SegmentedControl,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { IconPhoto } from "@tabler/icons-react";
import type { ComponentType, EntityId, Project } from "@web-bg/engine";

import { assetSource } from "../../assets.js";
import type { PictureInput } from "../../assets.js";
import { useDesign } from "../context.js";
import { EditError, plainError } from "../edit.js";
import { addAttribute, addPiece } from "../edits/index.js";
import { PiecePicture } from "../PiecePicture.js";
import { PictureField } from "../fields/PictureField.js";
import { piecePicture } from "../edits/pictures.js";
import { CloseIcon, PlusIcon } from "../icons.js";
import { defaultPieceName, pieceDisplayName } from "../tree/actions.js";
import { ColumnMenu } from "./ColumnMenu.js";
import { pictureName, sheetColumns } from "./columns.js";
import type { SheetColumn } from "./columns.js";
import { formatTable, parseTable, planPaste } from "./paste.js";
import type { PasteProblem, PastePosition } from "./paste.js";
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

interface Notice {
  text?: string | undefined;
  problems?: PasteProblem[] | undefined;
}

function isKind(value: string): value is ComponentType {
  return KINDS.includes(value as ComponentType);
}

function columnWidth(column: SheetColumn): number {
  if (column.kind === "name") return NAME_WIDTH;
  if (column.kind === "copies") return 80;
  if (column.kind === "starts") return 180;
  if (column.kind === "face") return 150;
  if (column.kind === "picture") return 280;
  if (column.kind === "text") return 220;
  return 140;
}

interface Rectangle {
  firstRow: number;
  lastRow: number;
  firstColumn: number;
  lastColumn: number;
}

function rectangle(anchor: Position, active: Position): Rectangle {
  return {
    firstRow: Math.min(anchor.row, active.row),
    lastRow: Math.max(anchor.row, active.row),
    firstColumn: Math.min(anchor.column, active.column),
    lastColumn: Math.max(anchor.column, active.column),
  };
}

function inRectangle(area: Rectangle, row: number, column: number): boolean {
  return (
    row >= area.firstRow &&
    row <= area.lastRow &&
    column >= area.firstColumn &&
    column <= area.lastColumn
  );
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard === undefined) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function errorReason(cause: unknown, project: Project): string {
  return cause instanceof EditError ? cause.message : plainError(cause, project);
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
  onMouseDown,
  onMouseEnter,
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
  onMouseDown: (event: ReactMouseEvent<HTMLDivElement>, position: Position) => void;
  onMouseEnter: (position: Position) => void;
  onCommit: (text: string, destination?: Position) => string | null;
  onCancel: () => void;
  cellRef: (element: HTMLDivElement | null) => void;
}) {
  const { project, scheme, select, edit, layoutId } = useDesign();
  const position = { row, column: columnIndex };
  const label = `${column.name}, row ${row + 1}: ${value}`;
  const [pictureOpen, setPictureOpen] = useState(false);
  const pictureValue = column.kind === "picture" ? piecePicture(project, piece.id) : "";
  const pictureSource = assetSource(project, pictureValue);
  const pictureLabel = pictureName(project, pictureValue);

  function changePicture(next: string): string | null {
    return edit((current) => {
      let value = next;
      if (next.startsWith("asset:")) {
        const id = next.slice("asset:".length);
        const asset = current.assets?.find((candidate) => candidate.id === id);
        if (asset === undefined) {
          throw new EditError(`There is no picture called “${next}”. Import it first.`);
        }
        value = asset.name;
      }
      return column.write(current, layoutId, piece.id, value);
    }, "sheet-picture");
  }

  function importPicture(picture: PictureInput): string | null {
    if (column.writeFile === undefined) return "This piece does not have a picture.";
    return edit(
      (current) => column.writeFile!(current, layoutId, piece.id, picture),
      "sheet-picture-file",
    );
  }

  function doubleClick(): void {
    if (column.kind === "picture") {
      setPictureOpen(true);
      return;
    }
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
      onMouseDown={(event) => onMouseDown(event, position)}
      onMouseEnter={() => onMouseEnter(position)}
      onDoubleClick={doubleClick}
      onKeyDown={(event) => {
        if (column.kind === "picture" && event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          setPictureOpen(true);
          return;
        }
        onKeyDown(event, position);
      }}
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
      ) : column.kind === "picture" ? (
        <Popover
          opened={pictureOpen}
          onChange={setPictureOpen}
          position="bottom-start"
          width={320}
          withinPortal
        >
          <Popover.Target>
            <UnstyledButton
              className={styles.sheetPictureButton}
              tabIndex={-1}
              aria-label={`Picture, row ${row + 1}`}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                setPictureOpen(true);
              }}
            >
              <span className={styles.sheetPicture}>
                {pictureSource === "" ? <IconPhoto size={18} /> : (
                  <img src={pictureSource} alt="" />
                )}
              </span>
              <Text component="span" size="sm" truncate className={styles.cellText}>
                {pictureLabel}
              </Text>
            </UnstyledButton>
          </Popover.Target>
          <Popover.Dropdown>
            <PictureField
              label={`Picture, row ${row + 1}`}
              value={pictureValue}
              onChange={changePicture}
              onFile={importPicture}
            />
          </Popover.Dropdown>
        </Popover>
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
  const [notice, setNotice] = useState<Notice | null>(null);
  const [headerColumn, setHeaderColumn] = useState<number | null>(null);
  const [addRowActive, setAddRowActive] = useState(false);
  const [menuColumn, setMenuColumn] = useState<number | null>(null);
  const [menuSignal, setMenuSignal] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef(new Map<string, HTMLDivElement>());
  const focusRequested = useRef(false);
  const drag = useRef<{ start: Position } | null>(null);
  const suppressClick = useRef(false);
  const sheetSelectionIds = useRef<string | null>(null);
  const headerRefs = useRef(new Map<number, HTMLDivElement>());
  const headerReturn = useRef<Position | null>(null);
  const addRowRef = useRef<HTMLButtonElement>(null);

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
    const up = () => {
      drag.current = null;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);

  useEffect(() => {
    if (headerColumn === null) return;
    const element = headerRefs.current.get(headerColumn);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [headerColumn, columns.length]);

  useEffect(() => {
    if (!addRowActive) return;
    addRowRef.current?.focus({ preventScroll: true });
    addRowRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [addRowActive, pieces.length]);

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
    if (selection.kind !== "pieces") return;
    const key = selection.ids.join("\u0000");
    const fromSheet = sheetSelectionIds.current === key;
    sheetSelectionIds.current = null;
    if (fromSheet) return;
    const rows = pieces.flatMap((piece, index) =>
      selection.ids.includes(piece.id) ? [index] : [],
    );
    if (rows.length === 0) return;
    const first = rows[0]!;
    const last = rows.at(-1)!;
    const together = rows.every((row, index) => index === 0 || row === rows[index - 1]! + 1);
    if (together) {
      setAnchor({ row: first, column: 0 });
      setActive({ row: last, column: columns.length - 1 });
    } else {
      const firstCell = { row: first, column: active.column };
      setAnchor(firstCell);
      setActive(firstCell);
    }
    setEditing(null);
  }, [active.column, columns.length, pieces, selection]);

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

  const range = rectangle(anchor, active);
  const selectedRows = new Set(
    selection.kind === "pieces"
      ? pieces.flatMap((piece, index) => (selection.ids.includes(piece.id) ? [index] : []))
      : [],
  );
  const rangeRows = pieces.slice(range.firstRow, range.lastRow + 1).map((piece) => piece.id);
  const rectangleMatchesSelection =
    selection.kind === "pieces" &&
    selection.ids.length === rangeRows.length &&
    rangeRows.every((id) => selection.ids.includes(id));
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
  const activeVisible = visiblePieces.some(({ row }) => row === active.row);
  const gridTabIndex =
    headerColumn !== null || addRowActive ? -1 : pieces.length === 0 || !activeVisible ? 0 : -1;

  function selectRows(first: number, last: number): void {
    const ids = pieces.slice(first, last + 1).map((piece) => piece.id);
    if (ids.length > 0) {
      sheetSelectionIds.current = ids.join("\u0000");
      select({ kind: "pieces", ids });
    }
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
    const selected = extend ? rectangle(anchor, destination) : rectangle(destination, destination);
    selectRows(selected.firstRow, selected.lastRow);
    focusRequested.current = true;
  }

  function activate(position: Position, shift: boolean): void {
    if (suppressClick.current) {
      suppressClick.current = false;
      drag.current = null;
      return;
    }
    if (shift) {
      moveTo(position, true);
      return;
    }
    setActive(position);
    setAnchor(position);
    selectRows(position.row, position.row);
    focusRequested.current = true;
  }

  function mouseDown(event: ReactMouseEvent<HTMLDivElement>, position: Position): void {
    if (event.button !== 0) return;
    event.preventDefault();
    drag.current = { start: position };
    suppressClick.current = false;
    setActive(position);
    setAnchor(position);
    selectRows(position.row, position.row);
    focusRequested.current = true;
  }

  function mouseEnter(position: Position): void {
    const current = drag.current;
    if (current === null) return;
    suppressClick.current = true;
    setActive(position);
    const selected = rectangle(current.start, position);
    selectRows(selected.firstRow, selected.lastRow);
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

  function selectedText(): string {
    const rows: string[][] = [];
    for (let row = range.firstRow; row <= range.lastRow; row += 1) {
      const piece = pieces[row];
      const values: string[] = [];
      for (let column = range.firstColumn; column <= range.lastColumn; column += 1) {
        const definition = columns[column];
        values.push(
          piece !== undefined && definition !== undefined
            ? definition.read(project, layoutId, piece)
            : "",
        );
      }
      rows.push(values);
    }
    return formatTable(rows);
  }

  function clearSelection(): void {
    const problems: PasteProblem[] = [];
    const message = edit((current) => {
      let next = current;
      const currentPieces = current.componentDefinitions.filter((piece) => piece.type === kind);
      const currentColumns = sheetColumns(current, kind, seats);
      for (let row = range.firstRow; row <= range.lastRow; row += 1) {
        const piece = currentPieces[row];
        if (piece === undefined) continue;
        for (let column = range.firstColumn; column <= range.lastColumn; column += 1) {
          const definition = currentColumns[column];
          if (definition === undefined) continue;
          try {
            next = definition.write(next, layoutId, piece.id, "");
          } catch (cause) {
            problems.push({
              row,
              column,
              text: "",
              reason: errorReason(cause, next),
              sheetRow: row,
              sheetColumn: column,
              pieceName: pieceDisplayName(next, piece.id),
              columnName: definition.name,
            });
          }
        }
      }
      return next;
    });
    if (message !== null) setNotice({ text: message });
    else if (problems.length > 0) setNotice({ problems });
  }

  async function copySelection(cut: boolean): Promise<void> {
    const copied = await writeClipboard(selectedText());
    if (!copied) {
      setNotice({ text: "Copy is not available in this browser." });
      return;
    }
    if (cut) clearSelection();
  }

  function copyColumn(column: SheetColumn): void {
    const rows = [[column.name]];
    for (const piece of pieces) {
      rows.push([column.read(project, layoutId, piece)]);
    }
    void writeClipboard(formatTable(rows)).then((copied) => {
      if (!copied) setNotice({ text: "Copy is not available in this browser." });
    });
  }

  function selectProblem(problem: PasteProblem): void {
    if (problem.sheetRow === undefined || problem.sheetColumn === undefined) return;
    const position = { row: problem.sheetRow, column: problem.sheetColumn };
    setActive(position);
    setAnchor(position);
    selectRows(position.row, position.row);
    scrollToPosition(position);
    focusRequested.current = true;
  }

  function paste(event: ReactClipboardEvent<HTMLDivElement>): void {
    if (editing !== null) return;
    event.preventDefault();
    event.stopPropagation();
    let cells = parseTable(event.clipboardData.getData("text/plain"));
    let at: PastePosition = { row: active.row, column: active.column };
    const single = cells.length === 1 && cells[0]?.length === 1;
    const area = rectangle(anchor, active);
    const rectangular = area.firstRow !== area.lastRow || area.firstColumn !== area.lastColumn;
    const fillRectangle = single && rectangular;
    if (fillRectangle) {
      const value = cells[0]![0]!;
      cells = Array.from({ length: area.lastRow - area.firstRow + 1 }, () =>
        Array.from({ length: area.lastColumn - area.firstColumn + 1 }, () => value),
      );
      at = { row: area.firstRow, column: area.firstColumn };
    }
    try {
      const plan = planPaste(project, layoutId, kind, cells, at, seats, {
        allowHeader: !fillRectangle,
      });
      const message = edit(plan.edit);
      if (message !== null) {
        setNotice({ text: message });
        return;
      }
      const text =
        plan.created > 0
          ? `Created ${plan.created} ${plan.created === 1 ? "piece" : "pieces"}.`
          : plan.newColumns.length > 0
            ? `Added ${plan.newColumns.join(", ")}.`
            : undefined;
      const problems = plan.problems.length > 0 ? plan.problems : undefined;
      setNotice(text === undefined && problems === undefined ? null : { text, problems });
      if (fillRectangle) {
        setAnchor({ row: area.firstRow, column: area.firstColumn });
        setActive({ row: area.lastRow, column: area.lastColumn });
      } else {
        setActive(at);
        setAnchor(at);
      }
      focusRequested.current = true;
    } catch (cause) {
      setNotice({ text: errorReason(cause, project) });
    }
  }

  function openHeader(column: number, returnPosition: Position): void {
    setAddRowActive(false);
    headerReturn.current = returnPosition;
    setHeaderColumn(column);
  }

  function openAddRow(): void {
    setHeaderColumn(null);
    setAddRowActive(true);
  }

  function openColumnMenu(column: number): void {
    setMenuColumn(column);
    setMenuSignal((current) => current + 1);
  }

  function headerKeyDown(event: ReactKeyboardEvent<HTMLDivElement>, column: number): void {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      const row = headerReturn.current?.row ?? 0;
      setHeaderColumn(null);
      moveTo({ row, column });
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      event.stopPropagation();
      const next = event.key === "ArrowRight" ? column + 1 : column - 1;
      setHeaderColumn(Math.max(0, Math.min(columns.length, next)));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      if (column === columns.length) addColumn();
      else openColumnMenu(column);
    }
  }

  function addRowKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key === "ArrowUp" && pieces.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      setAddRowActive(false);
      moveTo({ row: pieces.length - 1, column: active.column });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      addPieceRow();
    }
  }

  function cellKeyDown(event: ReactKeyboardEvent<HTMLDivElement>, position: Position): void {
    const key = event.key;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && key.toLocaleLowerCase() === "a") {
      event.preventDefault();
      event.stopPropagation();
      if (pieces.length === 0 || columns.length === 0) return;
      const last = { row: pieces.length - 1, column: columns.length - 1 };
      setAnchor({ row: 0, column: 0 });
      setActive(last);
      selectRows(0, pieces.length - 1);
      scrollToPosition(last);
      focusRequested.current = true;
    } else if (mod && (key.toLocaleLowerCase() === "c" || key.toLocaleLowerCase() === "x")) {
      event.preventDefault();
      event.stopPropagation();
      void copySelection(key.toLocaleLowerCase() === "x");
    } else if (!mod && !event.shiftKey && key === "ArrowUp" && position.row === 0) {
      event.preventDefault();
      event.stopPropagation();
      openHeader(position.column, position);
    } else if (
      !mod &&
      !event.shiftKey &&
      key === "ArrowDown" &&
      position.row === pieces.length - 1
    ) {
      event.preventDefault();
      event.stopPropagation();
      openAddRow();
    } else if (
      !mod &&
      !event.shiftKey &&
      key === "ArrowRight" &&
      position.column === columns.length - 1
    ) {
      event.preventDefault();
      event.stopPropagation();
      openHeader(columns.length, position);
    } else if (
      key === "ArrowUp" ||
      key === "ArrowDown" ||
      key === "ArrowLeft" ||
      key === "ArrowRight"
    ) {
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
      clearSelection();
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
      setAddRowActive(false);
      setHeaderColumn(null);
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
      setHeaderColumn(null);
      setAddRowActive(false);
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
      {notice !== null ? (
        <Alert
          className={styles.notice}
          role="status"
          title={notice.problems !== undefined ? "Paste problems" : "Sheet notice"}
        >
          {notice.text !== undefined ? <Text size="sm">{notice.text}</Text> : null}
          {notice.problems?.map((problem, index) => (
            <UnstyledButton
              className={styles.problem}
              key={`${problem.row}:${problem.column}:${index}`}
              onClick={() => selectProblem(problem)}
            >
              <Text size="sm">
                {problem.pieceName ?? `Row ${problem.row + 1}`},{" "}
                {problem.columnName ?? `column ${problem.column + 1}`}: {problem.reason}
                {problem.text !== "" && !problem.reason.includes(problem.text)
                  ? ` “${problem.text}”`
                  : ""}
              </Text>
            </UnstyledButton>
          ))}
          <ActionIcon
            className={styles.noticeClose}
            aria-label="Close notice"
            variant="subtle"
            size="sm"
            onClick={() => setNotice(null)}
          >
            <CloseIcon size={16} />
          </ActionIcon>
        </Alert>
      ) : null}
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
          tabIndex={gridTabIndex}
          className={styles.grid}
          onFocus={(event) => {
            if (event.target !== event.currentTarget) return;
            if (pieces.length === 0 || activeVisible || headerColumn !== null || addRowActive)
              return;
            focusRequested.current = true;
            scrollToPosition(active);
          }}
          onPaste={paste}
          style={{ width: totalWidth, minWidth: "100%", height: contentHeight }}
        >
          <div
            role="row"
            aria-rowindex={0}
            className={styles.headerRow}
            style={{ gridTemplateColumns: gridTemplate, height: HEADER_HEIGHT }}
          >
            {columns.map((column, index) => (
              <div
                role="columnheader"
                aria-colindex={index + 1}
                aria-label={column.name}
                className={`${styles.headerCell} ${index === 0 ? styles.stickyColumn : ""}`}
                key={column.id}
                ref={(element) => {
                  if (element === null) headerRefs.current.delete(index);
                  else headerRefs.current.set(index, element);
                }}
                tabIndex={headerColumn === index ? 0 : -1}
                onKeyDown={(event) => headerKeyDown(event, index)}
              >
                <div className={styles.columnHeader}>
                  <Text size="sm" fw={600} truncate>
                    {column.name}
                  </Text>
                  <ColumnMenu
                    column={column}
                    columns={columns}
                    kind={kind}
                    onCopy={copyColumn}
                    openSignal={menuColumn === index ? menuSignal : 0}
                    onNotice={(text) => setNotice({ text })}
                  />
                </div>
              </div>
            ))}
            <div
              role="columnheader"
              aria-colindex={columns.length + 1}
              className={styles.addColumnCell}
              ref={(element) => {
                if (element === null) headerRefs.current.delete(columns.length);
                else headerRefs.current.set(columns.length, element);
              }}
              tabIndex={headerColumn === columns.length ? 0 : -1}
              onKeyDown={(event) => headerKeyDown(event, columns.length)}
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
              aria-rowindex={row + 1}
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
                    selected={
                      rectangleMatchesSelection
                        ? inRectangle(range, row, columnIndex)
                        : selectedRows.has(row)
                    }
                    editing={isEditing}
                    onActivate={activate}
                    onKeyDown={cellKeyDown}
                    onMouseDown={mouseDown}
                    onMouseEnter={mouseEnter}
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
            aria-rowindex={pieces.length + 1}
            className={styles.addRow}
            style={{ gridTemplateColumns: gridTemplate, top: contentHeight - ADD_ROW_HEIGHT }}
          >
            <div role="gridcell" aria-colindex={1} className={styles.addPieceCell}>
              <Button
                ref={addRowRef}
                tabIndex={addRowActive ? 0 : -1}
                variant="subtle"
                onKeyDown={addRowKeyDown}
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
