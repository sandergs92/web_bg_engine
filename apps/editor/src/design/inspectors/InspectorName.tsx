import { Text } from "@mantine/core";

import { useDesign } from "../context.js";
import { updatePiece } from "../edits/pieces.js";
import { TextField } from "../fields/Fields.js";
import { pieceDisplayName, renameSelection, selectionName } from "../tree/actions.js";
import { selectedZoneIds } from "../selection.js";
import type { Selection } from "../selection.js";

function titleValue(
  selection: Selection,
  names: readonly string[],
): { value: string; mixed: boolean } {
  if (selection.kind !== "pieces" || selection.ids.length < 2) {
    return { value: names[0] ?? "", mixed: false };
  }
  const first = names[0] ?? "";
  const mixed = names.some((name) => name !== first);
  return { value: mixed ? "" : first, mixed };
}

function kindName(type: string | undefined): string {
  if (type === undefined) return "";
  return `${type[0]!.toUpperCase()}${type.slice(1)}`;
}

export function InspectorName() {
  const { project, selection, edit, endEdit } = useDesign();
  const names =
    selection.kind === "pieces"
      ? selection.ids.map((id) => pieceDisplayName(project, id))
      : [selectionName(project, selection)];
  const title = titleValue(selection, names);
  const pieceId =
    selection.kind === "pieces"
      ? selection.ids[0]
      : selection.kind === "placed"
        ? project.layouts
            .flatMap((layout) => layout.components)
            .find((piece) => piece.id === selection.id)?.definitionId
        : undefined;
  const kinds =
    selection.kind === "pieces"
      ? selection.ids.map(
          (id) => project.componentDefinitions.find((piece) => piece.id === id)?.type,
        )
      : [project.componentDefinitions.find((piece) => piece.id === pieceId)?.type];
  const sameKind = kinds.every((kind) => kind === kinds[0]);
  const kind = sameKind ? kindName(kinds[0]) : "Mixed";
  const key = JSON.stringify(selection);

  if (selection.kind === "zone" && selectedZoneIds(selection).length > 1) {
    return (
      <div key={key}>
        <Text>{title.value}</Text>
        <Text size="xs">Zones</Text>
      </div>
    );
  }
  if (selection.kind === "placed" || selection.kind === "region" || selection.kind === "cardFace") {
    return (
      <div key={key}>
        <Text>{title.value}</Text>
        {selection.kind === "placed" ? <Text size="xs">{kind}</Text> : null}
      </div>
    );
  }
  return (
    <div key={key}>
      <TextField
        compact
        {...(selection.kind === "project" ? { id: "project-name" } : {})}
        label="Name"
        value={title.value}
        mixed={title.mixed}
        onEndEdit={endEdit}
        onChange={(name) =>
          edit((current) => {
            if (selection.kind === "pieces" && selection.ids.length > 1) {
              return selection.ids.reduce((next, id) => updatePiece(next, id, { name }), current);
            }
            return renameSelection(current, selection, name);
          }, `inspector-title-${selection.kind}`)
        }
      />
      {selection.kind === "pieces" ? (
        <Text size="xs">{selection.ids.length > 1 ? `${selection.ids.length} pieces` : kind}</Text>
      ) : null}
    </div>
  );
}
