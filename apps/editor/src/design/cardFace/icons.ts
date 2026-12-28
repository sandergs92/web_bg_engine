import type { ComponentType } from "react";
import { IconForms, IconHash, IconLetterT, IconPhoto, IconStar } from "@tabler/icons-react";
import type { CardRegionDefinition } from "@web-bg/engine";

type Icon = ComponentType<{ size?: number | string }>;

export const regionIcons: Record<CardRegionDefinition["kind"], Icon> = {
  title: IconLetterT,
  text: IconForms,
  image: IconPhoto,
  icon: IconStar,
  field: IconHash,
};
