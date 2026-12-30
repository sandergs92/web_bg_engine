import { useEffect, useState } from "react";
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
} from "react";
import {
  ActionIcon,
  Button,
  Group,
  Menu,
  Modal,
  Stack,
  Textarea,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconClick,
  IconClipboard,
  IconEye,
  IconEyeOff,
  IconGripVertical,
  IconH2,
  IconMinus,
  IconPlus,
  IconSum,
  IconTrash,
} from "@tabler/icons-react";
import type { EntityId, SheetDefinition, SheetRow } from "@web-bg/engine";

import { useDesign } from "../context.js";
import { selectionAfterDelete } from "../selection.js";
import {
  addSheetRow,
  deleteSheetRow,
  moveSheetRow,
  pasteSheetRows,
  updateSheet,
  updateSheetRow,
} from "../edits/sheets.js";
import type { SheetRowPatch } from "../edits/sheets.js";
import { FieldGroup, NumberField, Pair, SelectField, TextField } from "../fields/Fields.js";
import styles from "./SheetInspector.module.css";

const rowKinds = [
  { value: "heading", label: "Heading" },
  { value: "line", label: "Line" },
  { value: "total", label: "Total" },
] as const;

const rowIcons = {
  heading: IconH2,
  line: IconMinus,
  total: IconSum,
};

function showsValue(row: SheetRow): string {
  if (row.valueId !== undefined) return `value:${row.valueId}`;
  if (row.attributeId !== undefined) return `attribute:${row.attributeId}`;
  return "";
}

function showsPatch(value: string): SheetRowPatch {
  if (value === "") return { valueId: undefined, attributeId: undefined };
  if (value.startsWith("value:")) {
    return { valueId: value.slice(6), attributeId: undefined };
  }
  return { attributeId: value.slice(10), valueId: undefined };
}

function RowMark({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip label={label}>
      <span className={styles.mark} role="img" aria-label={label}>
        {children}
      </span>
    </Tooltip>
  );
}

function SheetInspectorContent({
  sheet,
  initialOpenRow,
}: {
  sheet: SheetDefinition;
  initialOpenRow?: EntityId;
}) {
  const { project, select, edit, endEdit } = useDesign();
  const [openRowId, setOpenRowId] = useState<EntityId | null>(
    initialOpenRow ?? sheet.rows[0]?.id ?? null,
  );
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);

  useEffect(() => {
    if (initialOpenRow !== undefined) setOpenRowId(initialOpenRow);
  }, [initialOpenRow]);

  useEffect(() => {
    if (openRowId !== null && sheet.rows.some((row) => row.id === openRowId)) return;
    setOpenRowId(sheet.rows[0]?.id ?? null);
  }, [openRowId, sheet.rows]);

  const sheetId = sheet.id;
  function changeSheet(patch: Partial<SheetDefinition>, key: string) {
    return edit((current) => updateSheet(current, sheetId, patch), key);
  }

  function changeRow(rowId: EntityId, patch: SheetRowPatch, key: string) {
    return edit((current) => updateSheetRow(current, sheetId, rowId, patch), key);
  }

  function selectSheetRow(row: SheetRow): void {
    setOpenRowId(row.id);
    select({ kind: "sheetRow", sheetId, rowId: row.id });
  }

  function moveRow(row: SheetRow, destination: number): void {
    const message = edit(
      (current) => moveSheetRow(current, sheetId, row.id, destination),
      `sheet-row-move-${row.id}`,
    );
    if (message === null) selectSheetRow(row);
  }

  function addRow(kind: SheetRow["kind"]): void {
    let addedId: EntityId | null = null;
    const message = edit((current) => {
      const before = new Set(
        current.sheets?.find((candidate) => candidate.id === sheetId)?.rows.map((row) => row.id) ??
          [],
      );
      const next = addSheetRow(current, sheetId, kind, openRowId ?? undefined);
      addedId =
        next.sheets
          ?.find((candidate) => candidate.id === sheetId)
          ?.rows.find((row) => !before.has(row.id))?.id ?? null;
      return next;
    }, `sheet-add-${kind}`);
    if (message === null && addedId !== null) {
      setOpenRowId(addedId);
      select({ kind: "sheetRow", sheetId, rowId: addedId });
    }
  }

  function deleteRow(row: SheetRow): void {
    let nextSelection = selectionAfterDelete(project, { kind: "sheetRow", sheetId, rowId: row.id });
    const message = edit((current) => {
      const next = deleteSheetRow(current, sheetId, row.id);
      nextSelection = selectionAfterDelete(next, { kind: "sheetRow", sheetId, rowId: row.id });
      return next;
    }, `sheet-row-delete-${row.id}`);
    if (message === null) {
      setOpenRowId(nextSelection.kind === "sheetRow" ? nextSelection.rowId : null);
      select(nextSelection);
    }
  }

  function dropRow(event: ReactDragEvent<HTMLDivElement>, row: SheetRow): void {
    event.preventDefault();
    const rowId = event.dataTransfer.getData("text/plain");
    if (rowId === row.id) return;
    const destination = sheet.rows.findIndex((candidate) => candidate.id === row.id);
    const message = edit(
      (current) => moveSheetRow(current, sheetId, rowId, destination),
      `sheet-row-drop-${rowId}`,
    );
    if (message === null) {
      const moved = sheet.rows.find((candidate) => candidate.id === rowId);
      if (moved !== undefined) selectSheetRow(moved);
    }
  }

  function handleKey(event: ReactKeyboardEvent<HTMLButtonElement>, row: SheetRow, index: number) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    event.stopPropagation();
    const destination = index + (event.key === "ArrowUp" ? -1 : 1);
    if (destination < 0 || destination >= sheet.rows.length) return;
    moveRow(row, destination);
  }

  function pasteRows(): void {
    const message = edit(
      (current) => pasteSheetRows(current, sheetId, pasteText, openRowId ?? undefined),
      "sheet-paste-rows",
    );
    if (message !== null) {
      setPasteError(message);
      return;
    }
    setPasteOpen(false);
    setPasteText("");
    setPasteError(null);
    select({ kind: "sheet", id: sheetId });
  }

  const values = project.derivedValues.filter((value) => value.perSeat === true);
  const showsOptions = [
    { value: "", label: "Nothing" },
    ...values.map((value) => ({
      value: `value:${value.id}`,
      label: `${value.name} (value)`,
    })),
    ...(project.seatAttributes ?? []).map((attribute) => ({
      value: `attribute:${attribute.id}`,
      label: `${attribute.name} (player attribute)`,
    })),
  ];
  const previewOptions = [
    { value: "", label: "Nothing" },
    ...values.map((value) => ({ value: value.id, label: value.name })),
  ];
  const actionOptions = [
    { value: "", label: "Nothing" },
    ...project.coreActions.map((action) => ({ value: action.id, label: action.name })),
  ];
  const showsName = (row: SheetRow): string => {
    const value = showsOptions.find((option) => option.value === showsValue(row));
    return value?.label ?? "Nothing";
  };
  const previewName = (row: SheetRow): string =>
    previewOptions.find((option) => option.value === (row.previewId ?? ""))?.label ?? "Nothing";
  const actionName = (row: SheetRow): string =>
    actionOptions.find((option) => option.value === (row.actionId ?? ""))?.label ?? "Nothing";

  return (
    <>
      <FieldGroup title="Position and size">
        <Pair>
          <NumberField
            label="X"
            value={sheet.shape.x}
            unit="mm"
            onEndEdit={endEdit}
            onChange={(x) => changeSheet({ shape: { ...sheet.shape, x } }, `sheet-x-${sheetId}`)}
          />
          <NumberField
            label="Y"
            value={sheet.shape.y}
            unit="mm"
            onEndEdit={endEdit}
            onChange={(y) => changeSheet({ shape: { ...sheet.shape, y } }, `sheet-y-${sheetId}`)}
          />
        </Pair>
        <Pair>
          <NumberField
            label="Width"
            value={sheet.shape.width}
            unit="mm"
            min={1}
            onEndEdit={endEdit}
            onChange={(width) =>
              changeSheet({ shape: { ...sheet.shape, width } }, `sheet-width-${sheetId}`)
            }
          />
          <NumberField
            label="Height"
            value={sheet.shape.height}
            unit="mm"
            min={1}
            onEndEdit={endEdit}
            onChange={(height) =>
              changeSheet({ shape: { ...sheet.shape, height } }, `sheet-height-${sheetId}`)
            }
          />
        </Pair>
        <SelectField
          label="In play"
          value={sheet.shownInPlay === false ? "never" : "always"}
          data={[
            { value: "always", label: "Always" },
            { value: "never", label: "Never" },
          ]}
          onEndEdit={endEdit}
          onChange={(value) =>
            changeSheet({ shownInPlay: value === "always" }, `sheet-in-play-${sheetId}`)
          }
        />
      </FieldGroup>
      <FieldGroup title="Rows">
        <Group gap="xs" wrap="nowrap">
          <Menu position="bottom-start" withinPortal>
            <Menu.Target>
              <Button size="xs" leftSection={<IconPlus size={14} />}>
                Add a row
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {rowKinds.map((kind) => (
                <Menu.Item key={kind.value} onClick={() => addRow(kind.value)}>
                  {kind.label}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
          <Button
            size="xs"
            variant="subtle"
            leftSection={<IconClipboard size={14} />}
            onClick={() => {
              setPasteError(null);
              setPasteOpen(true);
            }}
          >
            Paste rows
          </Button>
        </Group>
        <Stack className={styles.rows} gap={0}>
          {sheet.rows.map((row, index) => {
            const KindIcon = rowIcons[row.kind];
            const open = row.id === openRowId;
            return (
              <div key={row.id}>
                <div
                  className={`${styles.row} ${open ? styles.openRow : ""}`}
                  onClick={() => selectSheetRow(row)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => dropRow(event, row)}
                >
                  <ActionIcon
                    className={styles.handle}
                    size="sm"
                    variant="subtle"
                    draggable
                    aria-label={`Drag row ${index + 1}`}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", row.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onKeyDown={(event) => handleKey(event, row, index)}
                  >
                    <IconGripVertical size={15} />
                  </ActionIcon>
                  <UnstyledButton
                    className={styles.kindButton}
                    aria-label={`Open row ${index + 1}`}
                    aria-pressed={open}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectSheetRow(row);
                    }}
                  >
                    <KindIcon size={16} />
                  </UnstyledButton>
                  <div className={styles.label} onFocus={() => selectSheetRow(row)}>
                    <TextField
                      compact
                      label={`Row ${index + 1} label`}
                      ariaLabel={`Row ${index + 1} label`}
                      value={row.label}
                      onEndEdit={endEdit}
                      onChange={(label) => changeRow(row.id, { label }, `sheet-label-${row.id}`)}
                    />
                  </div>
                  {row.kind === "heading" ? null : (
                    <span className={styles.marks}>
                      <RowMark label={`Shows ${showsName(row)}`}>
                        <IconEye size={14} />
                      </RowMark>
                      <RowMark label={`While empty shows ${previewName(row)}`}>
                        <IconEyeOff size={14} />
                      </RowMark>
                      <RowMark label={`A click plays ${actionName(row)}`}>
                        <IconClick size={14} />
                      </RowMark>
                    </span>
                  )}
                </div>
                {open ? (
                  <Stack className={styles.rowFields} gap="xs">
                    <SelectField
                      label="Kind"
                      value={row.kind}
                      data={rowKinds}
                      onEndEdit={endEdit}
                      onChange={(kind) =>
                        changeRow(
                          row.id,
                          { kind: kind as SheetRow["kind"] },
                          `sheet-kind-${row.id}`,
                        )
                      }
                    />
                    {row.kind === "heading" ? null : (
                      <>
                        <SelectField
                          label="Shows"
                          value={showsValue(row)}
                          data={showsOptions}
                          onEndEdit={endEdit}
                          onChange={(value) =>
                            changeRow(row.id, showsPatch(value), `sheet-shows-${row.id}`)
                          }
                        />
                        <SelectField
                          label="While empty shows"
                          value={row.previewId ?? ""}
                          data={previewOptions}
                          onEndEdit={endEdit}
                          onChange={(value) =>
                            changeRow(
                              row.id,
                              { previewId: value === "" ? undefined : value },
                              `sheet-preview-${row.id}`,
                            )
                          }
                        />
                        <SelectField
                          label="A click plays"
                          value={row.actionId ?? ""}
                          data={actionOptions}
                          onEndEdit={endEdit}
                          onChange={(value) =>
                            changeRow(
                              row.id,
                              { actionId: value === "" ? undefined : value },
                              `sheet-action-${row.id}`,
                            )
                          }
                        />
                      </>
                    )}
                    <Button
                      size="xs"
                      variant="subtle"
                      color="red"
                      leftSection={<IconTrash size={14} />}
                      onClick={() => deleteRow(row)}
                    >
                      Delete row
                    </Button>
                  </Stack>
                ) : null}
              </div>
            );
          })}
        </Stack>
      </FieldGroup>
      <Modal opened={pasteOpen} onClose={() => setPasteOpen(false)} title="Paste rows" centered>
        <Stack gap="md">
          <Textarea
            label="Row labels"
            description="One label per line."
            minRows={5}
            value={pasteText}
            onChange={(event) => setPasteText(event.currentTarget.value)}
            error={pasteError}
          />
          <Group justify="flex-end">
            <Button variant="subtle" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={pasteRows}>Paste rows</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

export function SheetInspector() {
  const { project, selection } = useDesign();
  const sheetId =
    selection.kind === "sheet"
      ? selection.id
      : selection.kind === "sheetRow"
        ? selection.sheetId
        : null;
  if (sheetId === null) return null;
  const sheet = (project.sheets ?? []).find((candidate) => candidate.id === sheetId);
  if (sheet === undefined) return null;
  return (
    <SheetInspectorContent
      key={sheet.id}
      sheet={sheet}
      {...(selection.kind === "sheetRow" ? { initialOpenRow: selection.rowId } : {})}
    />
  );
}
