import { Stack, Text } from "@mantine/core";

import { useDesign } from "../context.js";
import { selectedZoneIds } from "../selection.js";
import { LegacyInspector } from "./LegacyInspector.js";
import { LayoutInspector } from "./LayoutInspector.js";
import { PieceInspector } from "./PieceInspector.js";
import { PlacedInspector } from "./PlacedInspector.js";
import { ProjectInspector } from "./ProjectInspector.js";
import { ZoneInspector } from "./ZoneInspector.js";
import styles from "./Inspector.module.css";

export function Inspector() {
  const { selection } = useDesign();
  if (selection.kind === "cardFace" || selection.kind === "region") {
    return <LegacyInspector />;
  }
  let content = <ProjectInspector />;
  if (selection.kind === "pieces") content = <PieceInspector />;
  if (selection.kind === "zone") {
    content =
      selectedZoneIds(selection).length > 1 ? (
        <Text size="sm">Several zones selected.</Text>
      ) : (
        <ZoneInspector />
      );
  }
  if (selection.kind === "placed") content = <PlacedInspector />;
  if (selection.kind === "layout") content = <LayoutInspector />;
  const selectionKey =
    selection.kind === "pieces"
      ? `pieces:${selection.ids.join(",")}`
      : selection.kind === "project"
        ? "project"
        : selection.kind === "zone" && selection.zones !== undefined
          ? `zones:${selection.zones.join(",")}`
          : `${selection.kind}:${selection.id}`;
  return (
    <Stack key={selectionKey} className={styles.inspector} gap="md">
      {content}
    </Stack>
  );
}
