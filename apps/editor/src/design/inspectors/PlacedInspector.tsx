import { Button, Text } from "@mantine/core";
import type {
  ComponentDefinition,
  ComponentInstance,
  EntityId,
  LayoutDefinition,
  Project,
} from "@web-bg/engine";

import { useDesign } from "../context.js";
import { EditError } from "../edit.js";
import { moveOnTable } from "../edits/table.js";
import {
  Advanced,
  FieldGroup,
  FieldLabel,
  NumberField,
  Pair,
  SelectField,
} from "../fields/Fields.js";
import { pieceDisplayName, zoneDisplayName } from "../tree/actions.js";
import { AdvancedId, AttributeValueField, seatOptions } from "./shared.js";

export function PlacedInspector() {
  const { project, layoutId, seats, selection, select, edit, endEdit } = useDesign();
  if (selection.kind !== "placed") return null;
  const layout = project.layouts.find((candidate) => candidate.id === layoutId);
  const placed = layout?.components.find((candidate) => candidate.id === selection.id);
  if (layout === undefined || placed === undefined) return null;
  const placedId = placed.id;
  const placedAttributes = placed.attributes;
  const definition = project.componentDefinitions.find(
    (candidate) => candidate.id === placed.definitionId,
  );
  if (definition === undefined) return null;
  const zone = layout.zones.find((candidate) => candidate.id === placed.zoneId);
  const zoneDefinition = project.zoneDefinitions.find(
    (candidate) => candidate.id === zone?.definitionId,
  );

  function change(
    key: string,
    update: (
      current: Project,
      currentLayout: LayoutDefinition,
      currentPlaced: ComponentInstance,
    ) => LayoutDefinition,
  ): string | null {
    return edit((currentProject) => {
      const currentLayout = currentProject.layouts.find((candidate) => candidate.id === layoutId);
      const currentPlaced = currentLayout?.components.find(
        (candidate) => candidate.id === placedId,
      );
      if (currentLayout === undefined || currentPlaced === undefined) {
        throw new EditError("Choose a placed piece to edit.");
      }
      const updated = update(currentProject, currentLayout, currentPlaced);
      return {
        ...currentProject,
        layouts: currentProject.layouts.map((candidate) =>
          candidate.id === layoutId ? updated : candidate,
        ),
      };
    }, key);
  }

  function move(
    zoneId: EntityId,
    player?: EntityId | null,
    cell?: { row: number; column: number } | null,
  ) {
    return edit((currentProject) => {
      const currentLayout = currentProject.layouts.find((candidate) => candidate.id === layoutId);
      const currentPlaced = currentLayout?.components.find(
        (candidate) => candidate.id === placedId,
      );
      if (currentPlaced === undefined) throw new EditError("Choose a placed piece to edit.");
      return moveOnTable(currentProject, layoutId, placedId, {
        zoneId,
        player: player === undefined ? currentPlaced.owner : player,
        ...(cell === undefined ? {} : { cell }),
      });
    });
  }

  const zoneChoices = layout.zones.map((candidate) => ({
    value: candidate.id,
    label: `${zoneDisplayName(project, candidate.definitionId)}${
      candidate.seatId === null
        ? ""
        : ` — ${seats.find((seat) => seat.id === candidate.seatId)?.displayName ?? "Player"}`
    }`,
  }));

  const ordinaryAttributes = definition.attributes.filter((attribute) => attribute.type !== "json");
  const jsonAttributes = definition.attributes.filter((attribute) => attribute.type === "json");

  function attributeField(attribute: ComponentDefinition["attributes"][number]) {
    const override = placedAttributes.find((candidate) => candidate.definitionId === attribute.id);
    return (
      <AttributeValueField
        key={attribute.id}
        attribute={attribute}
        value={override === undefined ? attribute.defaultValue : override.value}
        onEndEdit={endEdit}
        onChange={(value) =>
          change("placed-attribute", (currentProject, currentLayout, currentPlaced) => ({
            ...currentLayout,
            components: currentLayout.components.map((candidate) => {
              if (candidate.id !== currentPlaced.id) return candidate;
              const attributes = candidate.attributes.filter(
                (item) => item.definitionId !== attribute.id,
              );
              return {
                ...candidate,
                attributes: [
                  ...attributes,
                  {
                    id: attribute.id,
                    definitionId: attribute.id,
                    name: attribute.name,
                    type: attribute.type,
                    value,
                  },
                ],
              };
            }),
          }))
        }
      />
    );
  }

  return (
    <>
      <FieldGroup title="Placed piece">
        <FieldLabel>Piece</FieldLabel>
        <Button
          variant="subtle"
          justify="flex-start"
          onClick={() => select({ kind: "pieces", ids: [definition.id] })}
        >
          {pieceDisplayName(project, definition.id)}
        </Button>
        <SelectField
          label="Zone"
          value={placed.zoneId}
          data={zoneChoices}
          onEndEdit={endEdit}
          onChange={(zoneId) => move(zoneId)}
        />
        {zoneDefinition?.type === "grid" || placed.cell !== null ? (
          <Pair>
            <NumberField
              label="Row"
              value={(placed.cell?.row ?? 0) + 1}
              min={1}
              allowDecimal={false}
              onEndEdit={endEdit}
              onChange={(row) =>
                move(placed.zoneId, undefined, {
                  row: row - 1,
                  column: placed.cell?.column ?? 0,
                })
              }
            />
            <NumberField
              label="Column"
              value={(placed.cell?.column ?? 0) + 1}
              min={1}
              allowDecimal={false}
              onEndEdit={endEdit}
              onChange={(column) =>
                move(placed.zoneId, undefined, {
                  row: placed.cell?.row ?? 0,
                  column: column - 1,
                })
              }
            />
          </Pair>
        ) : null}
        <SelectField
          label="Player"
          value={placed.owner ?? (zoneDefinition?.perSeat === true ? (seats[0]?.id ?? "") : "")}
          data={
            zoneDefinition?.perSeat === true
              ? seatOptions(seats).filter((option) => option.value !== "")
              : seatOptions(seats)
          }
          onEndEdit={endEdit}
          onChange={(player) => move(placed.zoneId, player === "" ? null : player)}
        />
        <SelectField
          label="State"
          value={placed.state ?? ""}
          data={[
            { value: "", label: "Front" },
            ...definition.states.map((state) => ({ value: state.id, label: state.name })),
          ]}
          onEndEdit={endEdit}
          onChange={(state) =>
            change("placed-state", (currentProject, currentLayout, currentPlaced) => ({
              ...currentLayout,
              components: currentLayout.components.map((candidate) =>
                candidate.id === currentPlaced.id
                  ? { ...candidate, state: state === "" ? null : state }
                  : candidate,
              ),
            }))
          }
        />
      </FieldGroup>

      <FieldGroup title="Own values">
        {ordinaryAttributes.length === 0 ? <Text size="sm">No own values.</Text> : null}
        {ordinaryAttributes.map(attributeField)}
      </FieldGroup>

      <Advanced>
        <AdvancedId id={placedId} onEndEdit={endEdit} />
        {jsonAttributes.map(attributeField)}
      </Advanced>
    </>
  );
}
