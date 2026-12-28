import { Button, Group, Select, Text } from "@mantine/core";
import type { EntityId } from "@web-bg/engine";

import { AppearanceEditor } from "../../AppearanceEditor.js";
import { CardFaceEditor } from "../../CardFaceEditor.js";
import { CardLayoutEditor } from "../../CardLayoutEditor.js";
import { ComponentAttributesEditor } from "../../ComponentAttributesEditor.js";
import { ComponentEditor } from "../../ComponentEditor.js";
import { ComponentStatesEditor } from "../../ComponentStatesEditor.js";
import { DieAppearanceEditor } from "../../DieAppearanceEditor.js";
import { LayoutEditor } from "../../LayoutEditor.js";
import { ProjectEditor } from "../../ProjectEditor.js";
import { ZoneEditor } from "../../ZoneEditor.js";
import { useDesign } from "../context.js";
import { moveRegion } from "../edits/cardFaces.js";
import { selectionName } from "../tree/actions.js";

function PieceEditors({ id }: { id: EntityId }) {
  const { project, edit, select } = useDesign();
  const piece = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (piece === undefined) return null;
  const onChange = (next: typeof project): void => {
    edit(() => next);
  };
  return (
    <>
      <Select
        id="component-selector"
        label="Piece"
        value={id}
        data={project.componentDefinitions.map((candidate) => ({
          value: candidate.id,
          label: selectionName(project, { kind: "pieces", ids: [candidate.id] }),
        }))}
        onChange={(value) => {
          if (value !== null) select({ kind: "pieces", ids: [value] });
        }}
      />
      <ComponentEditor project={project} componentId={id} onChange={onChange} />
      <ComponentStatesEditor project={project} componentId={id} onChange={onChange} />
      <ComponentAttributesEditor project={project} componentId={id} onChange={onChange} />
      {piece.type === "board" || piece.type === "token" ? (
        <AppearanceEditor project={project} componentId={id} onChange={onChange} />
      ) : piece.type === "die" ? (
        <DieAppearanceEditor project={project} componentId={id} onChange={onChange} />
      ) : piece.appearance?.kind === "card" ? (
        <>
          <CardFaceEditor project={project} componentId={id} side="front" onChange={onChange} />
          <CardFaceEditor project={project} componentId={id} side="back" onChange={onChange} />
        </>
      ) : (
        <Text size="sm">Card face settings come next.</Text>
      )}
    </>
  );
}

function ZoneInspector() {
  const { project, seats, selection, select, edit } = useDesign();
  if (selection.kind !== "zone") return null;
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === selection.id);
  if (zone === undefined) return null;
  const onChange = (next: typeof project): void => {
    edit(() => next);
  };
  return (
    <>
      <Select
        id="zone-selector"
        label="Zone"
        value={selection.id}
        data={project.zoneDefinitions.map((candidate) => ({
          value: candidate.id,
          label: selectionName(project, { kind: "zone", id: candidate.id }),
        }))}
        onChange={(value) => {
          if (value !== null) select({ kind: "zone", id: value });
        }}
      />
      <ZoneEditor project={project} zoneId={selection.id} seats={seats} onChange={onChange} />
    </>
  );
}

function LayoutInspector() {
  const { project, seats, selection, select, edit, layoutId } = useDesign();
  if (selection.kind !== "layout") return null;
  const layout = project.layouts.find((candidate) => candidate.id === selection.id);
  if (layout === undefined) return null;
  const onChange = (next: typeof project): void => {
    edit(() => next);
  };
  return (
    <>
      <Select
        id="layout-selector"
        label="Table layout"
        value={selection.id}
        data={project.layouts.map((candidate) => ({
          value: candidate.id,
          label: selectionName(project, { kind: "layout", id: candidate.id }),
        }))}
        onChange={(value) => {
          if (value !== null) select({ kind: "layout", id: value });
        }}
      />
      <LayoutEditor
        project={project}
        layoutId={selection.id}
        seats={seats}
        onLayoutChange={(id) => select({ kind: "layout", id })}
        onChange={onChange}
      />
      {layout.id === layoutId ? null : <Text size="sm">Open this layout to edit its table.</Text>}
    </>
  );
}

function FaceInspector() {
  const { project, selection, select, edit } = useDesign();
  if (selection.kind !== "cardFace" && selection.kind !== "region") return null;
  const faceId = selection.kind === "cardFace" ? selection.id : selection.faceId;
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
  if (face === undefined) return null;
  const onChange = (next: typeof project): void => {
    edit(() => next);
  };
  return (
    <>
      <Select
        id="card-layout-selector"
        label="Card face"
        value={faceId}
        data={(project.cardLayouts ?? []).map((candidate) => ({
          value: candidate.id,
          label: selectionName(project, { kind: "cardFace", id: candidate.id }),
        }))}
        onChange={(value) => {
          if (value !== null) select({ kind: "cardFace", id: value });
        }}
      />
      {selection.kind === "region" ? (
        <Group gap="xs">
          <Button
            size="xs"
            variant="default"
            disabled={face.regions[0]?.id === selection.id}
            onClick={() => edit((current) => moveRegion(current, faceId, selection.id, "left"))}
          >
            Move region up
          </Button>
          <Button
            size="xs"
            variant="default"
            disabled={face.regions.at(-1)?.id === selection.id}
            onClick={() => edit((current) => moveRegion(current, faceId, selection.id, "right"))}
          >
            Move region down
          </Button>
        </Group>
      ) : null}
      <CardLayoutEditor project={project} layoutId={faceId} onChange={onChange} />
    </>
  );
}

/** The old property editors remain reachable while the new inspectors are built. */
export function LegacyInspector() {
  const { project, seats, selection, select, edit, layoutId } = useDesign();
  const onProjectChange = (next: typeof project): void => {
    edit(() => next);
  };
  let content = <ProjectEditor project={project} onChange={onProjectChange} />;
  if (selection.kind === "pieces" && selection.ids.length > 1) {
    content = <Text size="sm">Several pieces selected.</Text>;
  } else if (selection.kind === "pieces" && selection.ids.length === 1) {
    content = <PieceEditors id={selection.ids[0]!} />;
  } else if (selection.kind === "zone") {
    content = <ZoneInspector />;
  } else if (selection.kind === "layout") {
    content = <LayoutInspector />;
  } else if (selection.kind === "cardFace" || selection.kind === "region") {
    content = <FaceInspector />;
  } else if (selection.kind === "placed") {
    content = (
      <LayoutEditor
        project={project}
        layoutId={layoutId}
        seats={seats}
        onLayoutChange={(id) => select({ kind: "layout", id })}
        onChange={onProjectChange}
      />
    );
  }
  return <div className="legacy-inspector">{content}</div>;
}
