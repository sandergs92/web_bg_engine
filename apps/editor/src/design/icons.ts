import type { ComponentType } from "react";
import {
  IconCards,
  IconCircle,
  IconCreditCard,
  IconPointer,
  IconDice,
  IconEyeOff,
  IconGridDots,
  IconHandStop,
  IconList,
  IconMap,
  IconNotebook,
  IconPolygon,
  IconPlus,
  IconSquareDashed,
  IconStack2,
  IconTable,
  IconTrack,
  IconUsersGroup,
} from "@tabler/icons-react";
import type { ComponentType as PieceType, ZoneType } from "@web-bg/engine";

type Icon = ComponentType<{ size?: number | string }>;

/** One icon per kind of thing, the same in the tree, the inspector and the menus. */
export const pieceIcons: Record<PieceType, Icon> = {
  card: IconCreditCard,
  token: IconCircle,
  die: IconDice,
  board: IconMap,
};

export const zoneIcons: Record<ZoneType, Icon> = {
  stack: IconStack2,
  row: IconList,
  pool: IconUsersGroup,
  grid: IconGridDots,
  track: IconTrack,
  hand: IconHandStop,
};

export const PiecesIcon: Icon = IconCards;
export const LayoutIcon: Icon = IconTable;
export const CardFaceIcon: Icon = IconNotebook;
export const HelperZoneIcon: Icon = IconEyeOff;
export const SelectToolIcon: Icon = IconPointer;
export const DrawZoneToolIcon: Icon = IconSquareDashed;
export const DrawFreeShapeToolIcon: Icon = IconPolygon;
export const PlusIcon: Icon = IconPlus;
