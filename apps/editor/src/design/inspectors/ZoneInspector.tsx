import { Group, Text } from "@mantine/core";
import type {
  EntityId,
  Project,
  ZoneAdjacency,
  ZoneDefinition,
  ZoneShape,
  ZoneType,
} from "@web-bg/engine";

import { useDesign } from "../context.js";
import { zoneIcons } from "../icons.js";
import { polygonToRectangle, rectangleToPolygon } from "../table/tools.js";
import { EditError } from "../edit.js";
import { newId } from "../edits/common.js";
import { setOtherPlacesEnabled, updateOtherPlace } from "../edits/otherPlaces.js";
import {
  setBorders,
  setPerPlayer,
  setZoneHost,
  setZoneKind,
  setZoneTopVisible,
  setZoneVisibility,
  updateZone,
} from "../edits/zones.js";
import {
  Advanced,
  FieldGroup,
  ListField,
  NumberField,
  Pair,
  PictureChoice,
  RemoveButton,
  SegmentedField,
  SelectField,
  SwitchField,
  TextField,
} from "../fields/Fields.js";
import type { PictureOption } from "../fields/Fields.js";
import { pieceDisplayName, zoneDisplayName } from "../tree/actions.js";
import { CellFields } from "./CellFields.js";
import { ZoneStarts } from "./StartingPieces.js";
import { AdvancedId, seatOptions, zoneOptions } from "./shared.js";

const holds: readonly PictureOption[] = [
  { value: "pile", label: "Pile", icon: zoneIcons.stack },
  { value: "row", label: "Row", icon: zoneIcons.row },
  { value: "group", label: "Group", icon: zoneIcons.pool },
  { value: "grid", label: "Grid", icon: zoneIcons.grid },
  { value: "track", label: "Track", icon: zoneIcons.track },
  { value: "hand", label: "Hand", icon: zoneIcons.hand },
];

function ghostName(index: number): string {
  return (
    ["Next player", "Player after that", "Third player after"][index] ?? `Player ${index + 1} after`
  );
}

function holdsValue(zone: ZoneDefinition): string {
  if (zone.type === "stack") return "pile";
  if (zone.type === "pool") return "group";
  return zone.type;
}

function zoneType(value: string): ZoneType {
  if (value === "pile") return "stack";
  if (value === "group") return "pool";
  return value as ZoneType;
}

function canonicalZoneId(project: Project, id: EntityId): EntityId {
  if (project.zoneDefinitions.some((zone) => zone.id === id)) return id;
  for (const layout of project.layouts) {
    const zone = layout.zones.find((candidate) => candidate.id === id);
    if (zone !== undefined) return zone.definitionId;
  }
  return id;
}

function borderTargets(project: Project, zoneId: EntityId): EntityId[] {
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === zoneId);
  if (zone === undefined) return [];
  return zone.adjacency
    .filter((link) => link.kind === "zone")
    .map((link) => canonicalZoneId(project, link.targetZoneId))
    .filter((id, index, ids) => ids.indexOf(id) === index);
}

function shapeBounds(shape: ZoneShape): { x: number; y: number; width: number; height: number } {
  if (shape.kind === "rectangle") {
    return { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
  }
  const xs = shape.points.map((point) => point.x);
  const ys = shape.points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function changeBounds(shape: ZoneShape, key: "x" | "y" | "width" | "height", value: number) {
  if (shape.kind === "rectangle") return { ...shape, [key]: value };
  const bounds = shapeBounds(shape);
  const next = { ...bounds, [key]: value };
  if (next.width <= 0 || next.height <= 0) {
    throw new EditError("That zone is too small.");
  }
  const scaleX = bounds.width === 0 ? 1 : next.width / bounds.width;
  const scaleY = bounds.height === 0 ? 1 : next.height / bounds.height;
  return {
    kind: "polygon" as const,
    points: shape.points.map((point) => ({
      x: next.x + (point.x - bounds.x) * scaleX,
      y: next.y + (point.y - bounds.y) * scaleY,
    })),
  };
}

export function ZoneInspector() {
  const { project, seats, selection, layoutId, edit, endEdit } = useDesign();
  if (selection.kind !== "zone") return null;
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === selection.id);
  if (zone === undefined) return null;
  const zoneId = zone.id;

  function change(
    key: string,
    update: (current: ZoneDefinition, currentProject: Project) => Partial<ZoneDefinition>,
  ): string | null {
    return edit((currentProject) => {
      const current = currentProject.zoneDefinitions.find((candidate) => candidate.id === zoneId);
      if (current === undefined) throw new EditError("Choose a zone to edit.");
      return updateZone(currentProject, zoneId, update(current, currentProject));
    }, key);
  }

  function changeNumber(key: "x" | "y" | "width" | "height", value: number): string | null {
    return change(`zone-${key}`, (current) => ({ shape: changeBounds(current.shape, key, value) }));
  }

  const bounds = shapeBounds(zone.shape);
  const chosenLayout = project.layouts.find((layout) => layout.id === layoutId);
  const hostChoices = (chosenLayout?.components ?? []).map((piece) => ({
    value: piece.id,
    label: pieceDisplayName(project, piece.definitionId),
  }));
  const currentHostId = zone.host.kind === "table" ? null : zone.host.componentId;
  if (currentHostId !== null && !hostChoices.some((choice) => choice.value === currentHostId)) {
    const hostPiece = project.layouts
      .flatMap((layout) => layout.components)
      .find((piece) => piece.id === currentHostId);
    if (hostPiece !== undefined) {
      hostChoices.push({
        value: currentHostId,
        label: pieceDisplayName(project, hostPiece.definitionId),
      });
    }
  }
  const targets = borderTargets(project, zoneId);
  const placeCount = Math.max(0, (project.seatRange?.maximum ?? seats.length) - 1);
  const places = zone.otherPlaces?.slice(0, placeCount) ?? [];
  const derived = zone.adjacency.filter((link) => link.kind === "derived");
  const derivedOptions = [
    { value: "", label: "No value" },
    ...project.derivedValues.map((value) => ({ value: value.id, label: value.name })),
  ];

  return (
    <>
      <FieldGroup title="In the game">
        <PictureChoice
          label="Holds"
          value={holdsValue(zone)}
          options={holds}
          onEndEdit={endEdit}
          onChange={(value) =>
            edit((current) => setZoneKind(current, zoneId, zoneType(value), seats), "zone-kind")
          }
        />
        <SegmentedField
          label="Who sees it"
          value={zone.visibility}
          data={[
            { value: "public", label: "Everybody" },
            { value: "owner-only", label: "Its player" },
            { value: "hidden-from-all", label: "Nobody" },
          ]}
          onEndEdit={endEdit}
          onChange={(visibility) =>
            edit(
              (current) =>
                setZoneVisibility(current, zoneId, visibility as ZoneDefinition["visibility"]),
              "zone-visibility",
            )
          }
        />
        {zone.type === "stack" && zone.visibility !== "public" ? (
          <SwitchField
            label="Everybody sees the top piece"
            value={zone.topVisible === true}
            onEndEdit={endEdit}
            onChange={(enabled) =>
              edit((current) => setZoneTopVisible(current, zoneId, enabled), "zone-top-visible")
            }
          />
        ) : null}
        {zone.type === "row" ||
        zone.type === "track" ||
        zone.type === "hand" ||
        zone.type === "pool" ? (
          <SwitchField
            label="Equal pieces on one pile"
            value={zone.stackEqual === true}
            onEndEdit={endEdit}
            onChange={(stackEqual) => change("zone-stack-equal", () => ({ stackEqual }))}
          />
        ) : null}
        <SwitchField
          label="Per player"
          value={zone.perSeat}
          onEndEdit={endEdit}
          onChange={(perSeat) =>
            edit((current) => setPerPlayer(current, zoneId, perSeat, seats), "zone-per-player")
          }
        />
        <SelectField
          label="In play"
          value={
            zone.shownInPlay === false
              ? "never"
              : zone.shownInPlay === "whenNotEmpty"
                ? "whenNotEmpty"
                : "always"
          }
          data={[
            { value: "always", label: "Always" },
            { value: "whenNotEmpty", label: "Only when something is in it" },
            { value: "never", label: "Never (a helper)" },
          ]}
          onEndEdit={endEdit}
          onChange={(value) =>
            change("zone-in-play", () => ({
              shownInPlay:
                value === "never" ? false : value === "whenNotEmpty" ? "whenNotEmpty" : true,
            }))
          }
        />
      </FieldGroup>

      <CellFields zone={zone} />

      <FieldGroup title="Other players' copies">
        <SwitchField
          label="On the table"
          value={zone.otherPlaces !== undefined}
          onEndEdit={endEdit}
          onChange={(enabled) =>
            edit(
              (current) =>
                setOtherPlacesEnabled(
                  current,
                  zoneId,
                  enabled,
                  current.seatRange?.maximum ?? seats.length,
                ),
              "zone-other-places",
            )
          }
        />
        {places.map((place, index) => (
          <FieldGroup title={ghostName(index)} key={index}>
            <Pair>
              <NumberField
                label="X"
                value={place.x}
                unit="mm"
                min={0}
                onEndEdit={endEdit}
                onChange={(value) =>
                  edit(
                    (current) => updateOtherPlace(current, zoneId, index, { x: value }),
                    `zone-ghost-x-${index}`,
                  )
                }
              />
              <NumberField
                label="Y"
                value={place.y}
                unit="mm"
                min={0}
                onEndEdit={endEdit}
                onChange={(value) =>
                  edit(
                    (current) => updateOtherPlace(current, zoneId, index, { y: value }),
                    `zone-ghost-y-${index}`,
                  )
                }
              />
            </Pair>
            <Pair>
              <NumberField
                label="Width"
                value={place.width}
                unit="mm"
                min={0.1}
                onEndEdit={endEdit}
                onChange={(value) =>
                  edit(
                    (current) => updateOtherPlace(current, zoneId, index, { width: value }),
                    `zone-ghost-width-${index}`,
                  )
                }
              />
              <NumberField
                label="Height"
                value={place.height}
                unit="mm"
                min={0.1}
                onEndEdit={endEdit}
                onChange={(value) =>
                  edit(
                    (current) => updateOtherPlace(current, zoneId, index, { height: value }),
                    `zone-ghost-height-${index}`,
                  )
                }
              />
            </Pair>
          </FieldGroup>
        ))}
      </FieldGroup>

      <FieldGroup title="Position and size">
        {zone.type !== "grid" ? (
          <SegmentedField
            label="Shape"
            value={zone.shape.kind}
            data={[
              { value: "rectangle", label: "Rectangle" },
              { value: "polygon", label: "Free shape" },
            ]}
            onEndEdit={endEdit}
            onChange={(value) =>
              change("zone-shape-kind", (current) => ({
                shape:
                  value === "polygon"
                    ? rectangleToPolygon(current.shape)
                    : polygonToRectangle(current.shape),
              }))
            }
          />
        ) : null}
        <Pair>
          <NumberField
            label="X"
            value={bounds.x}
            unit="mm"
            onEndEdit={endEdit}
            onChange={(value) => changeNumber("x", value)}
          />
          <NumberField
            label="Y"
            value={bounds.y}
            unit="mm"
            onEndEdit={endEdit}
            onChange={(value) => changeNumber("y", value)}
          />
        </Pair>
        <Pair>
          <NumberField
            id="zone-shape-width"
            label="Width"
            value={bounds.width}
            unit="mm"
            min={0.1}
            onEndEdit={endEdit}
            onChange={(value) => changeNumber("width", value)}
          />
          <NumberField
            id="zone-shape-height"
            label="Height"
            value={bounds.height}
            unit="mm"
            min={0.1}
            onEndEdit={endEdit}
            onChange={(value) => changeNumber("height", value)}
          />
        </Pair>
      </FieldGroup>

      <FieldGroup title="Borders">
        {targets.map((target) => {
          const name = zoneDisplayName(project, target);
          return (
            <Group key={target} justify="space-between" wrap="wrap">
              <Text size="sm">{name}</Text>
              <RemoveButton
                label={`Remove border ${name}`}
                onClick={() =>
                  edit((current) =>
                    setBorders(
                      current,
                      zoneId,
                      borderTargets(current, zoneId).filter((id) => id !== target),
                    ),
                  )
                }
              />
            </Group>
          );
        })}
        <SelectField
          label="Add a border"
          value=""
          placeholder="Choose a zone"
          data={zoneOptions(project).filter(
            (option) => option.value !== zoneId && !targets.includes(option.value),
          )}
          onEndEdit={endEdit}
          onChange={(target) =>
            edit((current) =>
              setBorders(current, zoneId, [...borderTargets(current, zoneId), target]),
            )
          }
        />
      </FieldGroup>

      <FieldGroup title="Sits on">
        <SelectField
          label="Sits on"
          value={zone.host.kind === "table" ? "" : zone.host.componentId}
          data={[{ value: "", label: "The table" }, ...hostChoices]}
          onEndEdit={endEdit}
          onChange={(componentId) =>
            edit(
              (current) =>
                setZoneHost(
                  current,
                  layoutId,
                  seats,
                  zoneId,
                  componentId === "" ? null : componentId,
                ),
              "zone-sits-on",
            )
          }
        />
      </FieldGroup>

      <ZoneStarts zoneId={zoneId} />

      <Advanced>
        <AdvancedId id={zoneId} onEndEdit={endEdit} />
        <TextField
          label="Counts as"
          value={zone.roleGranted ?? ""}
          placeholder="No role"
          onEndEdit={endEdit}
          onChange={(value) =>
            change("zone-counts-as", () => ({ roleGranted: value === "" ? null : value }))
          }
        />
        <SelectField
          label="Owner"
          value={zone.owner ?? ""}
          data={seatOptions(seats)}
          onEndEdit={endEdit}
          onChange={(owner) => change("zone-owner", () => ({ owner: owner === "" ? null : owner }))}
        />
        <ListField
          title="Borders that depend on a value"
          empty={derived.length === 0 ? "No value-dependent borders." : undefined}
          addLabel="Add a value-dependent border"
          onAdd={() =>
            edit((current) => {
              const other = current.zoneDefinitions.find((candidate) => candidate.id !== zoneId);
              if (other === undefined) throw new EditError("Add another zone first.");
              const link: ZoneAdjacency = {
                id: newId(current, "border"),
                zoneId,
                targetZoneId: other.id,
                kind: "derived",
                derivedValueId: current.derivedValues[0]?.id ?? null,
              };
              const currentZone = current.zoneDefinitions.find(
                (candidate) => candidate.id === zoneId,
              );
              if (currentZone === undefined) throw new EditError("Choose a zone to edit.");
              return updateZone(current, zoneId, {
                adjacency: [...currentZone.adjacency, link],
              });
            })
          }
        >
          {derived.map((link, index) => (
            <Group key={link.id} justify="space-between" wrap="wrap">
              <Text size="sm">
                {zoneDisplayName(project, canonicalZoneId(project, link.targetZoneId))}
              </Text>
              <SelectField
                label={`Value ${index + 1}`}
                value={link.derivedValueId ?? ""}
                data={derivedOptions}
                onEndEdit={endEdit}
                onChange={(value) =>
                  change("zone-derived-border", (current) => ({
                    adjacency: current.adjacency.map((candidate) =>
                      candidate.id === link.id
                        ? { ...candidate, derivedValueId: value === "" ? null : value }
                        : candidate,
                    ),
                  }))
                }
              />
              <RemoveButton
                label={`Remove value-dependent border ${index + 1}`}
                onClick={() =>
                  change("zone-derived-border", (current) => ({
                    adjacency: current.adjacency.filter((candidate) => candidate.id !== link.id),
                  }))
                }
              />
            </Group>
          ))}
        </ListField>
      </Advanced>
    </>
  );
}
