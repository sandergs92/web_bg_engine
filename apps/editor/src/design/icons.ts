import type { ComponentType } from "react";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCards,
  IconCheck,
  IconCircle,
  IconCopy,
  IconCreditCard,
  IconPointer,
  IconDice,
  IconDots,
  IconEye,
  IconEyeOff,
  IconGridDots,
  IconHandStop,
  IconList,
  IconListDetails,
  IconMap,
  IconNotebook,
  IconPencil,
  IconPolygon,
  IconPlus,
  IconSquareDashed,
  IconStack2,
  IconTable,
  IconTrash,
  IconTrack,
  IconUsersGroup,
  IconX,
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
export const SheetIcon: Icon = IconListDetails;
export const CardFaceIcon: Icon = IconNotebook;
export const HelperZoneIcon: Icon = IconEyeOff;
export const SelectToolIcon: Icon = IconPointer;
export const DrawZoneToolIcon: Icon = IconSquareDashed;
export const DrawFreeShapeToolIcon: Icon = IconPolygon;
export const PlusIcon: Icon = IconPlus;
export const ColumnMenuIcon: Icon = IconDots;
export const CopyIcon: Icon = IconCopy;
export const RenameIcon: Icon = IconPencil;
export const DeleteIcon: Icon = IconTrash;
export const PlayersIcon: Icon = IconEye;
export const HidePlayersIcon: Icon = IconEyeOff;
export const MoveLeftIcon: Icon = IconArrowLeft;
export const MoveRightIcon: Icon = IconArrowRight;
export const CloseIcon: Icon = IconX;
export const CheckIcon: Icon = IconCheck;
