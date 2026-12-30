import { useEffect, useMemo, useRef, useState } from "react";
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
} from "react";
import {
  ActionIcon,
  Badge,
  Group,
  Menu,
  ScrollArea,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import {
  IconChevronDown,
  IconChevronRight,
  IconChevronsLeft,
  IconCopy,
  IconDots,
  IconLayoutGrid,
  IconPencil,
  IconPlus,
  IconSearch,
  IconStack,
  IconTrash,
} from "@tabler/icons-react";
import type { ComponentType, EntityId, Project, ZoneType } from "@web-bg/engine";

import { writeComponentDrag } from "../../dragTypes.js";
import {
  addCardFace,
  addLayout,
  addPiece,
  addSheet,
  addZone,
  bringZoneBack,
  layoutHasZone,
  removeZoneFromLayout,
  renameLayout,
  zoneMenuLabel,
} from "../edits/index.js";
import { useDesign } from "../context.js";
import {
  CardFaceIcon,
  LayoutIcon,
  PiecesIcon,
  SheetIcon,
  pieceIcons,
  zoneIcons,
} from "../icons.js";
import { selectionIncludes } from "../selection.js";
import type { Selection } from "../selection.js";
import { projectSelection } from "../selection.js";
import {
  defaultCardFaceName,
  defaultLayoutName,
  defaultPieceName,
  defaultSheetName,
  defaultZoneName,
  pieceDisplayName,
  renameSelection,
  selectionName,
} from "./actions.js";
import styles from "./DesignTree.module.css";

/** Differs from the key of the card face itself, which has a row of its own. */
const GROUP_KEY = "group:";

interface RowData {
  key: string;
  label: string;
  ariaLabel?: string;
  selection: Selection;
  icon: ReactNode;
  draggable?: boolean;
  group?: boolean;
  expanded?: boolean;
  depth?: number;
  otherLayout?: boolean;
  leaveOutLabel?: string | undefined;
  onLeaveOut?: (() => void) | undefined;
  onBringBack?: (() => void) | undefined;
}

interface AddItem {
  key: string;
  label: string;
  description: string;
  icon: ReactNode;
  run: () => void;
}

function AddMenu({ label, items }: { label: string; items: AddItem[] }) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon aria-label={label} size="sm" variant="subtle">
          <IconPlus size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {items.map((item) => (
          <Menu.Item
            key={item.key}
            aria-label={item.label}
            leftSection={item.icon}
            onClick={item.run}
          >
            <div className={styles.addItem}>
              <Text size="sm">{item.label}</Text>
              <Text size="xs" c="dimmed">
                {item.description}
              </Text>
            </div>
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

function GroupHeader({
  title,
  icon,
  count,
  addLabel,
  items,
}: {
  title: string;
  icon: ReactNode;
  count: number;
  addLabel?: string;
  items: AddItem[];
}) {
  return (
    <div className={styles.groupHeader}>
      <Group className={styles.groupTitle} gap="xs" wrap="nowrap">
        <span className={styles.groupIcon}>{icon}</span>
        <Text size="sm" fw={600}>
          {title}
        </Text>
        <Badge size="sm" variant="light">
          {count}
        </Badge>
      </Group>
      {addLabel === undefined || items.length === 0 ? null : (
        <AddMenu label={addLabel} items={items} />
      )}
    </div>
  );
}

function RowView({
  row,
  selected,
  focused,
  renaming,
  renameValue,
  renameError,
  rowRef,
  onFocus,
  onSelect,
  onRename,
  onRenameValue,
  onRenameCommit,
  onRenameCancel,
  onDuplicate,
  onDelete,
  onToggleGroup,
  onFold,
  onArrow,
}: {
  row: RowData;
  selected: boolean;
  focused: boolean;
  renaming: boolean;
  renameValue: string;
  renameError: string | null;
  rowRef: (element: HTMLButtonElement | null) => void;
  onFocus: () => void;
  onSelect: (shift: boolean) => void;
  onRename: () => void;
  onRenameValue: (value: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggleGroup: () => void;
  onFold: (expand: boolean) => void;
  onArrow: (direction: -1 | 1) => void;
}) {
  const skipBlur = useRef(false);
  useEffect(() => {
    if (renaming) skipBlur.current = false;
  }, [renaming]);

  function keyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      onArrow(event.key === "ArrowDown" ? 1 : -1);
    } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && row.group === true) {
      event.preventDefault();
      onFold(event.key === "ArrowRight");
    } else if (event.key === "Enter") {
      event.preventDefault();
      onSelect(event.shiftKey);
    } else if (event.key === "F2" && row.selection.kind !== "project") {
      event.preventDefault();
      onRename();
    } else if (event.key === "Delete" && row.selection.kind !== "project") {
      event.preventDefault();
      // The screen has the same key for the selected thing, which may be another one.
      event.stopPropagation();
      onDelete();
    }
  }

  if (renaming) {
    return (
      <TextInput
        className={styles.rename}
        aria-label={`Rename ${row.label}`}
        value={renameValue}
        error={renameError}
        autoFocus
        onChange={(event) => onRenameValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            skipBlur.current = true;
            onRenameCommit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            skipBlur.current = true;
            onRenameCancel();
          }
        }}
        onBlur={() => {
          if (skipBlur.current) {
            skipBlur.current = false;
            return;
          }
          onRenameCommit();
        }}
      />
    );
  }

  return (
    <div className={styles.row}>
      {row.group !== true ? null : (
        <ActionIcon
          className={styles.fold}
          size="xs"
          variant="subtle"
          aria-label={`${row.expanded === true ? "Collapse" : "Expand"} ${
            row.ariaLabel ?? row.label
          }`}
          onClick={onToggleGroup}
        >
          {row.expanded === true ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
        </ActionIcon>
      )}
      <UnstyledButton
        ref={rowRef}
        className={styles.rowButton}
        data-selected={selected || undefined}
        data-depth={row.depth}
        data-other-layout={row.otherLayout || undefined}
        aria-pressed={selected}
        aria-label={row.selection.kind === "project" ? "Project" : (row.ariaLabel ?? row.label)}
        tabIndex={focused ? 0 : -1}
        draggable={row.draggable === true}
        onFocus={onFocus}
        onClick={(event) => onSelect(event.shiftKey)}
        onDoubleClick={(event) => {
          event.preventDefault();
          onRename();
        }}
        onKeyDown={keyDown}
        onDragStart={(event: ReactDragEvent<HTMLButtonElement>) => {
          if (row.selection.kind === "pieces" && row.selection.ids.length === 1) {
            writeComponentDrag(event.dataTransfer, row.selection.ids[0]!);
          }
        }}
      >
        <span className={styles.rowIcon}>{row.icon}</span>
        <Text component="span" size="sm" truncate className={styles.rowLabel} title={row.label}>
          {row.label}
        </Text>
        {row.group === true ? (
          <Badge size="sm" variant="light">
            {row.selection.kind === "pieces" ? row.selection.ids.length : ""}
          </Badge>
        ) : null}
      </UnstyledButton>
      {row.selection.kind === "project" ? null : (
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <ActionIcon
              className={styles.rowMenu}
              size="xs"
              variant="subtle"
              aria-label={`Actions for ${row.ariaLabel ?? row.label}`}
            >
              <IconDots size={16} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            {row.group === true ||
            row.selection.kind === "placed" ||
            row.selection.kind === "region" ? null : (
              <Menu.Item leftSection={<IconPencil size={16} />} onClick={onRename}>
                Rename
              </Menu.Item>
            )}
            <Menu.Item leftSection={<IconCopy size={16} />} onClick={onDuplicate}>
              Duplicate
            </Menu.Item>
            {row.onBringBack !== undefined ? (
              <Menu.Item onClick={row.onBringBack}>Bring back</Menu.Item>
            ) : row.onLeaveOut !== undefined ? (
              <Menu.Item onClick={row.onLeaveOut}>{row.leaveOutLabel}</Menu.Item>
            ) : null}
            <Menu.Item color="danger" leftSection={<IconTrash size={16} />} onClick={onDelete}>
              Delete
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
    </div>
  );
}

function pieceIcon(type: ComponentType): ReactNode {
  const Icon = pieceIcons[type];
  return <Icon size={16} />;
}

function pieceLabel(project: Project, id: EntityId): string {
  return pieceDisplayName(project, id);
}

function zoneIcon(type: ZoneType): ReactNode {
  const Icon = zoneIcons[type];
  return <Icon size={16} />;
}

const AUTOMATIC_GROUP = "automatic";

function cardGroupKey(project: Project, piece: Project["componentDefinitions"][number]): string {
  if (piece.appearance?.kind !== "card") return AUTOMATIC_GROUP;
  const faceId = piece.appearance.front.layoutId;
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
  if (
    face === undefined ||
    face.regions.length === 0 ||
    (face as { automatic?: boolean }).automatic === true
  ) {
    return AUTOMATIC_GROUP;
  }
  return `face:${faceId}`;
}

function makePieceRows(project: Project, expanded: ReadonlySet<string>): RowData[] {
  const rows: RowData[] = [];
  const groups = new Map<string, typeof project.componentDefinitions>();
  for (const piece of project.componentDefinitions) {
    if (piece.type !== "card") continue;
    const key = cardGroupKey(project, piece);
    const group = groups.get(key) ?? [];
    group.push(piece);
    groups.set(key, group);
  }
  const emitted = new Set<string>();
  for (const piece of project.componentDefinitions) {
    if (piece.type === "card") {
      const key = cardGroupKey(project, piece);
      const group = groups.get(key) ?? [];
      if (group.length > 1) {
        if (!emitted.has(key)) {
          emitted.add(key);
          const automatic = key === AUTOMATIC_GROUP;
          const faceId = piece.appearance?.kind === "card" ? piece.appearance.front.layoutId : "";
          const label = automatic
            ? "Automatic"
            : selectionName(project, { kind: "cardFace", id: faceId });
          const isExpanded = expanded.has(key);
          rows.push({
            key: `${GROUP_KEY}${key}`,
            label,
            ariaLabel: `${label}, ${group.length} cards`,
            selection: { kind: "pieces", ids: group.map((candidate) => candidate.id) },
            icon: <CardFaceIcon size={16} />,
            group: true,
            expanded: isExpanded,
          });
          if (isExpanded) {
            for (const candidate of group) {
              rows.push({
                key: `piece:${candidate.id}`,
                label: pieceLabel(project, candidate.id),
                selection: { kind: "pieces", ids: [candidate.id] },
                icon: pieceIcon(candidate.type),
                draggable: true,
                depth: 1,
              });
            }
          }
        }
        continue;
      }
    }
    rows.push({
      key: `piece:${piece.id}`,
      label: pieceLabel(project, piece.id),
      selection: { kind: "pieces", ids: [piece.id] },
      icon: pieceIcon(piece.type),
      draggable: true,
    });
  }
  return rows;
}

function matches(row: RowData, query: string, project: Project): boolean {
  if (query === "") return true;
  if (row.label.toLocaleLowerCase().includes(query)) return true;
  if (row.selection.kind !== "pieces") return false;
  return row.selection.ids.some((id) =>
    pieceLabel(project, id).toLocaleLowerCase().includes(query),
  );
}

export function DesignTree({ onHide }: { onHide: () => void }) {
  const { project, layoutId, selection, select, edit, endEdit, duplicate, requestDelete } =
    useDesign();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState("project");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const normalizedQuery = query.trim().toLocaleLowerCase();

  const pieceItems: AddItem[] = (["card", "token", "die", "board"] as const).map((type) => ({
    key: type,
    label: type === "card" ? "Card" : type === "token" ? "Token" : type === "die" ? "Die" : "Board",
    description: {
      card: "Cards with a face and values.",
      token: "Tokens moved around the table.",
      die: "Dice with numbered faces.",
      board: "A board that holds zones and pieces.",
    }[type],
    icon: pieceIcon(type),
    run: () => {
      let addedId: EntityId | null = null;
      const message = edit((current) => {
        const next = addPiece(current, type, defaultPieceName(current, type));
        addedId = next.componentDefinitions.at(-1)!.id;
        return next;
      });
      if (message === null && addedId !== null) select({ kind: "pieces", ids: [addedId] });
    },
  }));

  const zoneKinds: { key: string; label: string; type: ZoneType; description: string }[] = [
    {
      key: "pile",
      label: "Pile",
      type: "stack",
      description: "Cards or tokens on top of each other.",
    },
    { key: "row", label: "Row", type: "row", description: "Pieces arranged in a row." },
    {
      key: "group",
      label: "Group",
      type: "pool",
      description: "Pieces kept together as a group.",
    },
    {
      key: "grid",
      label: "Grid",
      type: "grid",
      description: "Pieces placed in rows and columns.",
    },
    {
      key: "track",
      label: "Track",
      type: "track",
      description: "Pieces moved along a track.",
    },
    {
      key: "hand",
      label: "Hand",
      type: "hand",
      description: "Cards one player holds.",
    },
  ];
  const zoneItems: AddItem[] = zoneKinds.map((kind) => ({
    key: kind.key,
    label: kind.label,
    description: kind.description,
    icon: zoneIcon(kind.type),
    run: () => {
      let addedId: EntityId | null = null;
      const message = edit((current) => {
        const next = addZone(current, kind.type, defaultZoneName(current), {
          kind: "rectangle",
          x: 20,
          y: 20,
          width: 120,
          height: 80,
        });
        addedId = next.zoneDefinitions.at(-1)!.id;
        return next;
      });
      if (message === null && addedId !== null) select({ kind: "zone", id: addedId });
    },
  }));

  const layoutItems: AddItem[] = [
    {
      key: "empty",
      label: "Empty layout",
      description: "Start with a blank table.",
      icon: <LayoutIcon size={16} />,
      run: () => {
        let id: EntityId | null = null;
        const message = edit((current) => {
          const added = addLayout(current, "empty", layoutId);
          id = added.layouts.at(-1)!.id;
          return renameLayout(added, id, defaultLayoutName(current));
        });
        if (message === null && id !== null) select({ kind: "layout", id });
      },
    },
    {
      key: "copy",
      label: "Copy current layout",
      description: "Keep its pieces and zones.",
      icon: <IconCopy size={16} />,
      run: () => {
        let id: EntityId | null = null;
        const message = edit((current) => {
          const next = addLayout(current, layoutId, "copy");
          id = next.layouts.at(-1)!.id;
          return next;
        });
        if (message === null && id !== null) select({ kind: "layout", id });
      },
    },
  ];
  const faceItems: AddItem[] = [
    {
      key: "face",
      label: "Card face",
      description: "A face shared by cards.",
      icon: <CardFaceIcon size={16} />,
      run: () => {
        let id: EntityId | null = null;
        const message = edit((current) => {
          const next = addCardFace(current, defaultCardFaceName(current));
          const added = next.cardLayouts?.at(-1);
          if (added === undefined) throw new Error("The card face was not created.");
          id = added.id;
          return next;
        });
        if (message === null && id !== null) select({ kind: "cardFace", id });
      },
    },
  ];

  const sheetItems: AddItem[] = [
    {
      key: "sheet",
      label: "Score sheet",
      description: "Per-player values, previews and actions on the table.",
      icon: <SheetIcon size={16} />,
      run: () => {
        let id: EntityId | null = null;
        const message = edit((current) => {
          const next = addSheet(current, defaultSheetName(current));
          id = next.sheets!.at(-1)!.id;
          return next;
        });
        if (message === null && id !== null) select({ kind: "sheet", id });
      },
    },
  ];

  const rows = useMemo<RowData[]>(() => {
    const projectRow: RowData = {
      key: "project",
      label: project.name,
      selection: projectSelection,
      icon: <IconLayoutGrid size={16} />,
    };
    const pieces = makePieceRows(project, expanded).map((row): RowData =>
      row.group === true
        ? { ...row, expanded: expanded.has(row.key.slice(GROUP_KEY.length)) }
        : row,
    );
    const openLayout = project.layouts.find((layout) => layout.id === layoutId);
    const zones: RowData[] = project.zoneDefinitions.map((zone) => ({
      key: `zone:${zone.id}`,
      label: selectionName(project, { kind: "zone", id: zone.id }),
      selection: { kind: "zone", id: zone.id },
      icon: zoneIcon(zone.type),
      otherLayout: openLayout === undefined || !layoutHasZone(openLayout, zone.id),
    }));
    const sheets: RowData[] = (project.sheets ?? []).map((sheet) => ({
      key: `sheet:${sheet.id}`,
      label: selectionName(project, { kind: "sheet", id: sheet.id }),
      selection: { kind: "sheet", id: sheet.id },
      icon: <SheetIcon size={16} />,
    }));
    const layouts: RowData[] = project.layouts.map((layout) => ({
      key: `layout:${layout.id}`,
      label: selectionName(project, { kind: "layout", id: layout.id }),
      selection: { kind: "layout", id: layout.id },
      icon: <LayoutIcon size={16} />,
    }));
    const faces: RowData[] = (project.cardLayouts ?? []).map((face) => ({
      key: `face:${face.id}`,
      label: selectionName(project, { kind: "cardFace", id: face.id }),
      selection: { kind: "cardFace", id: face.id },
      icon: <CardFaceIcon size={16} />,
    }));
    return [projectRow, ...pieces, ...zones, ...sheets, ...layouts, ...faces].filter((row) =>
      matches(row, normalizedQuery, project),
    );
  }, [project, expanded, normalizedQuery, layoutId]);

  useEffect(() => {
    if (!rows.some((row) => row.key === focused) && rows[0] !== undefined) setFocused(rows[0].key);
  }, [rows, focused]);

  function focusArrow(direction: -1 | 1): void {
    const index = rows.findIndex((row) => row.key === focused);
    const next = rows[Math.max(0, Math.min(rows.length - 1, index + direction))];
    if (next === undefined) return;
    setFocused(next.key);
    rowRefs.current.get(next.key)?.focus();
  }

  function beginRename(row: RowData): void {
    if (
      row.selection.kind === "project" ||
      row.selection.kind === "placed" ||
      row.selection.kind === "region"
    )
      return;
    if (row.selection.kind === "pieces" && row.selection.ids.length !== 1) return;
    setRenaming(row.key);
    setRenameValue(selectionName(project, row.selection));
    setRenameError(null);
  }

  function commitRename(row: RowData): void {
    const message = edit(
      (current) => renameSelection(current, row.selection, renameValue),
      `rename:${row.key}`,
    );
    if (message === null) {
      endEdit();
      setRenaming(null);
      setRenameError(null);
    } else {
      setRenameError(message);
    }
  }

  function toggleGroup(key: string): void {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function foldGroup(key: string, expand: boolean): void {
    setExpanded((current) => {
      const next = new Set(current);
      if (expand) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function renderRow(row: RowData): ReactNode {
    if (row.selection.kind === "zone" && row.selection.zones === undefined) {
      const zoneId = row.selection.id;
      const leaveOutLabel = row.otherLayout ? null : zoneMenuLabel(project, layoutId, zoneId);
      row = {
        ...row,
        leaveOutLabel: leaveOutLabel ?? undefined,
        onLeaveOut:
          leaveOutLabel === null
            ? undefined
            : () => {
                edit((current) => removeZoneFromLayout(current, layoutId, zoneId));
              },
        onBringBack: row.otherLayout
          ? () => {
              const message = edit((current) => bringZoneBack(current, layoutId, zoneId));
              if (message === null) select(row.selection);
            }
          : undefined,
      };
    }
    return (
      <RowView
        key={row.key}
        row={row}
        selected={selectionIncludes(selection, row.selection)}
        focused={focused === row.key}
        renaming={renaming === row.key}
        renameValue={renameValue}
        renameError={renaming === row.key ? renameError : null}
        rowRef={(element) => {
          if (element === null) rowRefs.current.delete(row.key);
          else rowRefs.current.set(row.key, element);
        }}
        onFocus={() => setFocused(row.key)}
        onSelect={(shift) => select(row.selection, shift)}
        onRename={() => beginRename(row)}
        onRenameValue={(value) => {
          setRenameValue(value);
          setRenameError(null);
        }}
        onRenameCommit={() => commitRename(row)}
        onRenameCancel={() => {
          setRenaming(null);
          setRenameError(null);
        }}
        onDuplicate={() => duplicate(row.selection)}
        onDelete={() => requestDelete(row.selection)}
        onToggleGroup={() => toggleGroup(row.key.slice(GROUP_KEY.length))}
        onFold={(expand) => foldGroup(row.key.slice(GROUP_KEY.length), expand)}
        onArrow={focusArrow}
      />
    );
  }

  const pieceRows = rows.filter(
    (row) => row.key === "project" || row.key.startsWith("piece:") || row.group === true,
  );
  const zoneRows = rows.filter((row) => row.key.startsWith("zone:") && !row.otherLayout);
  const otherZoneRows = rows.filter((row) => row.key.startsWith("zone:") && row.otherLayout);
  const sheetRows = rows.filter((row) => row.key.startsWith("sheet:"));
  const layoutRows = rows.filter((row) => row.key.startsWith("layout:"));
  const faceRows = rows.filter((row) => row.key.startsWith("face:") && row.group !== true);

  return (
    <nav className={styles.tree} aria-label="Design items">
      <div className={styles.panelHeader}>
        <TextInput
          className={styles.search}
          aria-label="Search"
          placeholder="Search"
          leftSection={<IconSearch size={16} />}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <ActionIcon aria-label="Hide tree" variant="subtle" onClick={onHide}>
          <IconChevronsLeft size={18} />
        </ActionIcon>
      </div>
      <ScrollArea className={styles.rows}>
        {renderRow(
          rows.find((row) => row.key === "project") ?? {
            key: "project",
            label: project.name,
            selection: projectSelection,
            icon: <IconLayoutGrid size={16} />,
          },
        )}
        <GroupHeader
          title="Pieces"
          icon={<PiecesIcon size={16} />}
          count={project.componentDefinitions.length}
          addLabel="Add piece"
          items={pieceItems}
        />
        {pieceRows.filter((row) => row.key !== "project").map(renderRow)}
        <GroupHeader
          title="Zones"
          icon={<IconStack size={16} />}
          count={zoneRows.length}
          addLabel="Add zone"
          items={zoneItems}
        />
        {zoneRows.map(renderRow)}
        {otherZoneRows.length === 0 ? null : (
          <GroupHeader
            title="In other layouts"
            icon={<LayoutIcon size={16} />}
            count={otherZoneRows.length}
            items={[]}
          />
        )}
        {otherZoneRows.map(renderRow)}
        <GroupHeader
          title="Score sheets"
          icon={<SheetIcon size={16} />}
          count={(project.sheets ?? []).length}
          addLabel="Add score sheet"
          items={sheetItems}
        />
        {sheetRows.map(renderRow)}
        <GroupHeader
          title="Table layouts"
          icon={<LayoutIcon size={16} />}
          count={project.layouts.length}
          addLabel="Add table layout"
          items={layoutItems}
        />
        {layoutRows.map(renderRow)}
        <GroupHeader
          title="Card faces"
          icon={<CardFaceIcon size={16} />}
          count={(project.cardLayouts ?? []).length}
          addLabel="Add card face"
          items={faceItems}
        />
        {faceRows.map(renderRow)}
      </ScrollArea>
    </nav>
  );
}
