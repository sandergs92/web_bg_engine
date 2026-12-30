import { Button, Text } from "@mantine/core";
import type { GridSide, ZoneDefinition } from "@web-bg/engine";

import { useDesign } from "../context.js";
import {
  defaultOutline,
  layoutHasZone,
  outlineDetails,
  setCellNames,
  setGridCellKind,
  setGridOutline,
  setGridSide,
  setZoneGrid,
} from "../edits/index.js";
import type { OutlineDetails, OutlineKind } from "../edits/gridRules.js";
import { requireOne } from "../edits/common.js";
import {
  ColorField,
  FieldGroup,
  NumberField,
  Pair,
  SelectField,
  SegmentedField,
} from "../fields/Fields.js";

const sideLabels: Record<GridSide, string> = {
  top: "Top",
  bottom: "Bottom",
  left: "Left",
  right: "Right",
};

function otherKind(kind: "numbers" | "letters"): "numbers" | "letters" {
  return kind === "numbers" ? "letters" : "numbers";
}

/** The presentation fields of a grid zone. */
export function CellFields({ zone }: { zone: ZoneDefinition }) {
  const {
    project,
    edit,
    endEdit,
    layoutId,
    seats,
    scheme,
    error,
    cellEditZoneId,
    onCellEditZoneChange,
  } = useDesign();
  if (zone.type !== "grid") return null;
  const grid = zone.grid ?? { rows: 1, columns: 1 };
  const kind = grid.cells ?? "square";
  const details = outlineDetails(grid);
  const openLayout = project.layouts.find((layout) => layout.id === layoutId);
  const onTable = openLayout !== undefined && layoutHasZone(openLayout, zone.id);
  const editing = onTable && cellEditZoneId === zone.id;

  function dimensions(rows: number, columns: number, key: string): string | null {
    return edit((current) => {
      const currentZone = requireOne(current.zoneDefinitions, zone.id, "zone");
      const currentGrid = currentZone.grid ?? { rows: 1, columns: 1 };
      if (currentGrid.cells === "hex" && outlineDetails(currentGrid).kind === "slanted") {
        return setGridOutline(current, zone.id, { kind: "slanted", rows, columns }, layoutId);
      }
      return setZoneGrid(current, zone.id, { rows, columns }, seats, layoutId);
    }, key);
  }

  function outlineChange(value: string): string | null {
    if (value === "" || value === "own") return null;
    const next = defaultOutline(value as OutlineKind, grid);
    return edit((current) => setGridOutline(current, zone.id, next, layoutId), "zone-outline");
  }

  function outlineNumber(
    next: Exclude<OutlineDetails, { kind: "own" | "slanted" }>,
  ): string | null {
    return edit(
      (current) => setGridOutline(current, zone.id, next, layoutId),
      `zone-outline-${next.kind}`,
    );
  }

  function namesChange(value: string): string | null {
    return edit(
      (current) =>
        setCellNames(
          current,
          zone.id,
          value === "none" ? null : { rows: "numbers", columns: "letters" },
        ),
      "zone-cell-names",
    );
  }

  function rowLabelsChange(value: string): string | null {
    const names = zone.cellNames;
    if (names === undefined) return null;
    const rows = value as "numbers" | "letters";
    const columns = rows === names.columns ? otherKind(rows) : names.columns;
    return edit(
      (current) => setCellNames(current, zone.id, { ...names, rows, columns }),
      "zone-row-labels",
    );
  }

  function columnLabelsChange(value: string): string | null {
    const names = zone.cellNames;
    if (names === undefined) return null;
    const columns = value as "numbers" | "letters";
    const rows = columns === names.rows ? otherKind(columns) : names.rows;
    return edit(
      (current) => setCellNames(current, zone.id, { ...names, rows, columns }),
      "zone-column-labels",
    );
  }

  function sideField(side: GridSide) {
    return (
      <ColorField
        key={side}
        label={sideLabels[side]}
        value={zone.sides?.[side] ?? ""}
        allowEmpty
        scheme={scheme}
        onEndEdit={endEdit}
        onChange={(colour) =>
          edit((current) => setGridSide(current, zone.id, side, colour), `zone-side-${side}`)
        }
      />
    );
  }

  function rowDirectionChange(value: string): string | null {
    const names = zone.cellNames;
    if (names === undefined) return null;
    const next =
      value === "bottom"
        ? { ...names, fromBottom: true }
        : { rows: names.rows, columns: names.columns };
    return edit((current) => setCellNames(current, zone.id, next), "zone-row-direction");
  }

  return (
    <FieldGroup title="Cells">
      <SegmentedField
        label="Shape"
        value={kind}
        data={[
          { value: "square", label: "Square" },
          { value: "hex", label: "Six-sided" },
        ]}
        onEndEdit={endEdit}
        onChange={(value) => {
          const cellKind = value === "hex" ? "hex" : "square";
          const message = edit(
            (current) => setGridCellKind(current, zone.id, cellKind, layoutId),
            "zone-cell-kind",
          );
          if (message === null) onCellEditZoneChange(null);
          return message;
        }}
      />
      {kind === "hex" ? (
        <SelectField
          label="Outline"
          value={details.kind}
          data={[
            { value: "slanted", label: "Slanted board" },
            { value: "triangle", label: "Triangle" },
            { value: "hexagon", label: "Hexagon" },
            { value: "rectangle", label: "Rectangle" },
            { value: "own", label: "Own shape", disabled: true },
          ]}
          onEndEdit={endEdit}
          keepValueOnNull
          onChange={outlineChange}
        />
      ) : null}
      {kind === "hex" && details.kind === "triangle" ? (
        <NumberField
          label="Rows"
          value={details.rows}
          min={1}
          allowDecimal={false}
          onEndEdit={endEdit}
          onChange={(rows) => outlineNumber({ kind: "triangle", rows })}
        />
      ) : null}
      {kind === "hex" && details.kind === "hexagon" ? (
        <NumberField
          label="Cells per side"
          value={details.side}
          min={2}
          allowDecimal={false}
          onEndEdit={endEdit}
          onChange={(side) => outlineNumber({ kind: "hexagon", side })}
        />
      ) : null}
      {kind === "hex" && details.kind === "rectangle" ? (
        <Pair>
          <NumberField
            label="Rows"
            value={details.rows}
            min={1}
            allowDecimal={false}
            onEndEdit={endEdit}
            onChange={(rows) =>
              outlineNumber({ kind: "rectangle", rows, cellsPerRow: details.cellsPerRow })
            }
          />
          <NumberField
            label="Cells per row"
            value={details.cellsPerRow}
            min={1}
            allowDecimal={false}
            onEndEdit={endEdit}
            onChange={(cellsPerRow) =>
              outlineNumber({ kind: "rectangle", rows: details.rows, cellsPerRow })
            }
          />
        </Pair>
      ) : null}
      {kind === "square" || details.kind === "slanted" || details.kind === "own" ? (
        <Pair>
          <NumberField
            label="Rows"
            value={grid.rows}
            min={1}
            allowDecimal={false}
            onEndEdit={endEdit}
            onChange={(rows) => dimensions(rows, grid.columns, "zone-rows")}
          />
          <NumberField
            label="Columns"
            value={grid.columns}
            min={1}
            allowDecimal={false}
            onEndEdit={endEdit}
            onChange={(columns) => dimensions(grid.rows, columns, "zone-columns")}
          />
        </Pair>
      ) : null}
      <Button
        variant={editing ? "filled" : "default"}
        aria-pressed={editing}
        disabled={!onTable}
        onClick={() => onCellEditZoneChange(editing ? null : zone.id)}
      >
        {editing ? "Done" : "Leave out cells"}
      </Button>
      {editing ? (
        <Text size="xs">
          Click a cell to take it away or bring it back. Escape or Done ends it.
        </Text>
      ) : null}
      {editing && error !== null ? (
        <Text size="xs" c="var(--danger)" role="alert">
          {error}
        </Text>
      ) : null}
      <Text size="sm" fw={600}>
        Sides
      </Text>
      <Pair>{sideField("top")}{sideField("bottom")}</Pair>
      <Pair>{sideField("left")}{sideField("right")}</Pair>
      <SelectField
        label="Names of the cells"
        value={zone.cellNames === undefined ? "none" : "named"}
        data={[
          { value: "none", label: "None" },
          { value: "named", label: "Letters and numbers" },
        ]}
        onEndEdit={endEdit}
        onChange={namesChange}
      />
      {zone.cellNames === undefined ? null : (
        <>
          <Pair>
            <SelectField
              label="Row labels"
              value={zone.cellNames.rows}
              data={[
                { value: "numbers", label: "Numbers" },
                { value: "letters", label: "Letters" },
              ]}
              onEndEdit={endEdit}
              onChange={rowLabelsChange}
            />
            <SelectField
              label="Column labels"
              value={zone.cellNames.columns}
              data={[
                { value: "numbers", label: "Numbers" },
                { value: "letters", label: "Letters" },
              ]}
              onEndEdit={endEdit}
              onChange={columnLabelsChange}
            />
          </Pair>
          <SelectField
            label={zone.cellNames.rows === "letters" ? "Row A stands" : "Row 1 stands"}
            value={zone.cellNames.fromBottom === true ? "bottom" : "top"}
            data={[
              { value: "top", label: "At the top" },
              { value: "bottom", label: "At the bottom" },
            ]}
            onEndEdit={endEdit}
            onChange={rowDirectionChange}
          />
        </>
      )}
    </FieldGroup>
  );
}
