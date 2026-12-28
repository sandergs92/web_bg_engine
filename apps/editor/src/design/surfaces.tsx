import { Center, Text } from "@mantine/core";
import type { ComponentType } from "react";
import { CardFaceIcon, LayoutIcon, PiecesIcon } from "./icons.js";

import { useDesign } from "./context.js";
import { Inspector } from "./inspectors/Inspector.js";
import type { Selection } from "./selection.js";
import { TableMain } from "./TableMain.js";
import { TableBar } from "./table/TableBar.js";

export interface SurfaceDefinition {
  kind: string;
  label: string;
  icon: ComponentType<{ size?: number | string }>;
  Main: ComponentType;
  Bar?: ComponentType;
  Inspector: ComponentType;
  accepts: (selection: Selection) => boolean;
}

function PiecesMain() {
  return (
    <Center className="design-canvas" aria-label="Pieces surface">
      <Text>The pieces sheet comes next.</Text>
    </Center>
  );
}

function CardFacesMain() {
  const { selection } = useDesign();
  const face =
    selection.kind === "cardFace" || selection.kind === "region"
      ? selection.kind === "cardFace"
        ? selection.id
        : selection.faceId
      : undefined;
  return (
    <Center className="design-canvas" aria-label="Card faces surface">
      <Text>
        {face === undefined ? "Choose a card face." : "The card face workspace comes next."}
      </Text>
    </Center>
  );
}

function accepts(...kinds: Selection["kind"][]): (selection: Selection) => boolean {
  return (selection) => kinds.includes(selection.kind);
}

/** Add a surface here; the tabs, selection routing and inspector use this registry. */
export const surfaces: SurfaceDefinition[] = [
  {
    kind: "table",
    label: "Table",
    icon: LayoutIcon,
    Main: TableMain,
    Bar: TableBar,
    Inspector,
    accepts: accepts("project", "pieces", "zone", "placed", "layout"),
  },
  {
    kind: "pieces",
    label: "Pieces",
    icon: PiecesIcon,
    Main: PiecesMain,
    Inspector,
    accepts: accepts("project", "pieces"),
  },
  {
    kind: "cardFaces",
    label: "Card faces",
    icon: CardFaceIcon,
    Main: CardFacesMain,
    Inspector,
    accepts: accepts("project", "cardFace", "region"),
  },
];

export function surfaceByKind(kind: string): SurfaceDefinition | undefined {
  return surfaces.find((surface) => surface.kind === kind);
}

export function surfaceForSelection(selection: Selection, current?: string): string | undefined {
  const currentSurface = surfaceByKind(current ?? "");
  if (currentSurface?.accepts(selection)) return currentSurface.kind;
  return [...surfaces].reverse().find((surface) => surface.accepts(selection))?.kind;
}
