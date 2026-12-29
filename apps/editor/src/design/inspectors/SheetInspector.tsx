import { ActionIcon, Button, Group, Stack, Text } from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from "@tabler/icons-react";
import type { EntityId, SheetDefinition, SheetRow } from "@web-bg/engine";

import { useDesign } from "../context.js";
import {
  addSheetRow,
  deleteSheetRow,
  moveSheetRow,
  updateSheet,
  updateSheetRow,
} from "../edits/sheets.js";
import type { SheetRowPatch } from "../edits/sheets.js";
import { FieldGroup, NumberField, Pair, SelectField, TextField } from "../fields/Fields.js";

const rowKinds = [
  { value: "heading", label: "Heading" },
  { value: "line", label: "Line" },
  { value: "total", label: "Total" },
];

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

export function SheetInspector() {
  const { project, selection, edit, endEdit } = useDesign();
  if (selection.kind !== "sheet") return null;
  const sheet = (project.sheets ?? []).find((candidate) => candidate.id === selection.id);
  if (sheet === undefined) return null;
  const sheetId = sheet.id;

  function changeSheet(patch: Partial<SheetDefinition>, key: string) {
    return edit((current) => updateSheet(current, sheetId, patch), key);
  }

  function changeRow(rowId: EntityId, patch: SheetRowPatch, key: string) {
    return edit((current) => updateSheetRow(current, sheetId, rowId, patch), key);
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
        <Group gap="xs">
          {(["heading", "line", "total"] as const).map((kind) => (
            <Button
              key={kind}
              size="xs"
              variant="subtle"
              leftSection={<IconPlus size={14} />}
              onClick={() =>
                edit((current) => addSheetRow(current, sheetId, kind), `sheet-add-${kind}`)
              }
            >
              Add {kind}
            </Button>
          ))}
        </Group>
        <Stack gap="md">
          {sheet.rows.map((row, index) => (
            <div key={row.id}>
              <Group justify="space-between" wrap="nowrap" mb="xs">
                <Text size="sm" fw={500}>
                  Row {index + 1}
                </Text>
                <Group gap={4} wrap="nowrap">
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    aria-label={`Move row ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() =>
                      edit(
                        (current) => moveSheetRow(current, sheetId, row.id, index - 1),
                        `sheet-row-up-${row.id}`,
                      )
                    }
                  >
                    <IconArrowUp size={15} />
                  </ActionIcon>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    aria-label={`Move row ${index + 1} down`}
                    disabled={index === sheet.rows.length - 1}
                    onClick={() =>
                      edit(
                        (current) => moveSheetRow(current, sheetId, row.id, index + 1),
                        `sheet-row-down-${row.id}`,
                      )
                    }
                  >
                    <IconArrowDown size={15} />
                  </ActionIcon>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    color="red"
                    aria-label={`Delete row ${index + 1}`}
                    onClick={() =>
                      edit(
                        (current) => deleteSheetRow(current, sheetId, row.id),
                        `sheet-row-delete-${row.id}`,
                      )
                    }
                  >
                    <IconTrash size={15} />
                  </ActionIcon>
                </Group>
              </Group>
              <Stack gap="xs">
                <TextField
                  compact
                  label={`Row ${index + 1} label`}
                  ariaLabel={`Row ${index + 1} label`}
                  value={row.label}
                  onEndEdit={endEdit}
                  onChange={(label) => changeRow(row.id, { label }, `sheet-label-${row.id}`)}
                />
                <SelectField
                  label={`Row ${index + 1} kind`}
                  value={row.kind}
                  data={rowKinds}
                  onEndEdit={endEdit}
                  onChange={(kind) =>
                    changeRow(row.id, { kind: kind as SheetRow["kind"] }, `sheet-kind-${row.id}`)
                  }
                />
                <SelectField
                  label={`Row ${index + 1} Shows`}
                  value={showsValue(row)}
                  data={showsOptions}
                  onEndEdit={endEdit}
                  onChange={(value) =>
                    changeRow(row.id, showsPatch(value), `sheet-shows-${row.id}`)
                  }
                />
                <SelectField
                  label={`Row ${index + 1} While empty shows`}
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
                  label={`Row ${index + 1} A click plays`}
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
              </Stack>
            </div>
          ))}
        </Stack>
      </FieldGroup>
    </>
  );
}
