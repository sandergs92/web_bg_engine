import { Text } from "@mantine/core";

import { useDesign } from "../context.js";
import { FieldGroup } from "../fields/Fields.js";

export function LayoutInspector() {
  const { project, selection } = useDesign();
  if (selection.kind !== "layout") return null;
  const layout = project.layouts.find((candidate) => candidate.id === selection.id);
  if (layout === undefined) return null;
  return (
    <FieldGroup title="Table layout">
      <Text size="xs">Players belong in the layout name.</Text>
      <Text size="sm">Pieces placed</Text>
      <Text size="lg" fw={600}>
        {layout.components.length}
      </Text>
    </FieldGroup>
  );
}
