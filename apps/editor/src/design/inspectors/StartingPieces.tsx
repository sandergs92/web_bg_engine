import type { ReactNode } from "react";
import { ActionIcon, Group, Stack, Text } from "@mantine/core";
import { IconMinus, IconPlus } from "@tabler/icons-react";
import type { EntityId, SeatId } from "@web-bg/engine";

import { useDesign } from "../context.js";
import { placeOnTable, removeFromTable, setStartZone } from "../edits/table.js";
import type { Place } from "../edits/table.js";
import { FieldGroup, Pair, SelectField } from "../fields/Fields.js";
import { pieceDisplayName, zoneDisplayName } from "../tree/actions.js";
import { commonValue, pieceOptions, seatOptions } from "./shared.js";

function CountButton({
  label,
  kind,
  onClick,
}: {
  label: string;
  kind: "add" | "remove";
  onClick: () => void;
}) {
  const Icon = kind === "add" ? IconPlus : IconMinus;
  return (
    <ActionIcon aria-label={label} variant="subtle" onClick={onClick}>
      <Icon size={16} />
    </ActionIcon>
  );
}

function StartingRow({
  name,
  count,
  onAdd,
  onRemove,
  player,
}: {
  name: string;
  count: number;
  onAdd: () => void;
  onRemove: () => void;
  player?: string | undefined;
}) {
  const suffix = player === undefined ? "" : ` for ${player}`;
  return (
    <Group justify="space-between" wrap="wrap">
      <Text size="sm">{name}</Text>
      <Group gap="xs" wrap="wrap">
        <CountButton label={`Remove one ${name}${suffix}`} kind="remove" onClick={onRemove} />
        <Text size="sm">{count}</Text>
        <CountButton label={`Add one ${name}${suffix}`} kind="add" onClick={onAdd} />
      </Group>
    </Group>
  );
}

export function ZoneStarts({ zoneId }: { zoneId: EntityId }) {
  const { project, layoutId, seats, edit, endEdit } = useDesign();
  const layout = project.layouts.find((candidate) => candidate.id === layoutId);
  const definition = project.zoneDefinitions.find((candidate) => candidate.id === zoneId);
  const zones = layout?.zones.filter((zone) => zone.definitionId === zoneId) ?? [];
  const instances =
    layout?.components.filter((piece) => zones.some((zone) => zone.id === piece.zoneId)) ?? [];
  const target = zones[0];
  const firstPlayer = seats[0]?.id ?? "s1";

  function add(pieceId: EntityId, player?: SeatId | null): string | null {
    return edit((current) => {
      const currentLayout = current.layouts.find((candidate) => candidate.id === layoutId);
      const currentZone = currentLayout?.zones.find((zone) => zone.definitionId === zoneId);
      if (currentLayout === undefined || currentZone === undefined) {
        throw new Error("Add a zone first.");
      }
      return placeOnTable(current, layoutId, pieceId, {
        zoneId: currentZone.id,
        player: player === undefined ? currentZone.seatId : player,
      });
    });
  }

  function remove(instanceId: EntityId): string | null {
    return edit((current) => removeFromTable(current, layoutId, instanceId));
  }

  function rows(members: typeof instances, player?: { id: SeatId; name: string }): ReactNode {
    const definitions = project.componentDefinitions.filter((piece) =>
      members.some((instance) => instance.definitionId === piece.id),
    );
    return definitions.map((piece) => {
      const count = members.filter((instance) => instance.definitionId === piece.id).length;
      const name = pieceDisplayName(project, piece.id);
      return (
        <StartingRow
          key={piece.id}
          name={name}
          count={count}
          player={player?.name}
          onRemove={() => {
            const member = members.filter((instance) => instance.definitionId === piece.id).at(-1);
            if (member !== undefined) remove(member.id);
          }}
          onAdd={() => add(piece.id, player?.id)}
        />
      );
    });
  }

  if (definition?.perSeat === true) {
    return (
      <FieldGroup title="Starts with">
        {target === undefined ? <Text size="sm">Add a zone first.</Text> : null}
        {seats.map((seat) => {
          const members = instances.filter(
            (piece) => piece.zoneId === target?.id && (piece.owner ?? firstPlayer) === seat.id,
          );
          return (
            <Stack key={seat.id} gap="sm">
              <Text size="sm" fw={600}>
                {seat.displayName}
              </Text>
              {rows(members, { id: seat.id, name: seat.displayName })}
              {target === undefined ? null : (
                <SelectField
                  key={`${seat.id}-${members.length}`}
                  label="Add a piece"
                  value=""
                  placeholder="Choose a piece"
                  data={pieceOptions(project)}
                  onEndEdit={endEdit}
                  onChange={(pieceId) => add(pieceId, seat.id)}
                />
              )}
              {members.length === 0 ? <Text size="xs">No starting pieces.</Text> : null}
            </Stack>
          );
        })}
      </FieldGroup>
    );
  }

  const definitions = project.componentDefinitions.filter((piece) =>
    instances.some((instance) => instance.definitionId === piece.id),
  );
  return (
    <FieldGroup title="Starts with">
      {target === undefined ? <Text size="sm">Add a zone first.</Text> : null}
      {definitions.map((piece) => {
        const members = instances.filter((instance) => instance.definitionId === piece.id);
        return (
          <StartingRow
            key={piece.id}
            name={pieceDisplayName(project, piece.id)}
            count={members.length}
            onRemove={() => {
              const member = members.at(-1);
              if (member !== undefined) remove(member.id);
            }}
            onAdd={() => add(piece.id)}
          />
        );
      })}
      {target === undefined ? null : (
        <SelectField
          key={`shared-${instances.length}`}
          label="Add a piece"
          value=""
          placeholder="Choose a piece"
          data={pieceOptions(project)}
          onEndEdit={endEdit}
          onChange={(pieceId) => add(pieceId)}
        />
      )}
      {instances.length === 0 ? <Text size="xs">No starting pieces.</Text> : null}
    </FieldGroup>
  );
}

export function PieceStartZone({ pieceIds }: { pieceIds: readonly EntityId[] }) {
  const { project, layoutId, seats, edit, endEdit } = useDesign();
  const layout = project.layouts.find((candidate) => candidate.id === layoutId);
  const copies = layout?.components.filter((piece) => pieceIds.includes(piece.definitionId)) ?? [];
  const zonesValue = commonValue(copies.map((piece) => piece.zoneId));
  const currentZone = zonesValue.value ?? layout?.zones[0]?.id ?? "";
  const zones = layout?.zones ?? [];
  const currentLayoutZone = zones.find((zone) => zone.id === currentZone) ?? zones[0];
  const definition = project.zoneDefinitions.find(
    (candidate) => candidate.id === currentLayoutZone?.definitionId,
  );
  const playersValue = commonValue(copies.map((piece) => piece.owner));
  const currentPlayer =
    playersValue.value ?? (definition?.perSeat === true ? (seats[0]?.id ?? "") : "");
  const data = zones.map((zone) => ({
    value: zone.id,
    label: `${zoneDisplayName(project, zone.definitionId)}${
      zone.seatId === null
        ? ""
        : ` — ${seats.find((seat) => seat.id === zone.seatId)?.displayName ?? "Player"}`
    }`,
  }));
  const playerSelect =
    definition?.perSeat === true ? (
      <SelectField
        label="Player"
        value={currentPlayer}
        mixed={playersValue.mixed}
        data={seatOptions(seats).filter((option) => option.value !== "")}
        onEndEdit={endEdit}
        onChange={(player) =>
          edit(
            (current) =>
              pieceIds.reduce(
                (next, id) => setStartZone(next, layoutId, id, { zoneId: currentZone, player }),
                current,
              ),
            "start-player",
          )
        }
      />
    ) : null;
  const startsSelect = (
    <SelectField
      label="Starts in"
      value={currentZone}
      mixed={zonesValue.mixed}
      data={data}
      onEndEdit={endEdit}
      onChange={(zoneId) =>
        edit((current) => {
          const currentLayout = current.layouts.find((candidate) => candidate.id === layoutId);
          const targetZone = currentLayout?.zones.find((zone) => zone.id === zoneId);
          const targetDefinition = current.zoneDefinitions.find(
            (candidate) => candidate.id === targetZone?.definitionId,
          );
          const player: SeatId | null | undefined =
            targetDefinition?.perSeat === true
              ? playersValue.mixed || currentPlayer === ""
                ? undefined
                : currentPlayer
              : null;
          const place: Place = { zoneId, ...(player === undefined ? {} : { player }) };
          return pieceIds.reduce((next, id) => setStartZone(next, layoutId, id, place), current);
        }, "start-zone")
      }
    />
  );
  return playerSelect === null ? (
    startsSelect
  ) : (
    <Pair>
      {startsSelect}
      {playerSelect}
    </Pair>
  );
}
