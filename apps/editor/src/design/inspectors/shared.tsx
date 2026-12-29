import type { ReactNode } from "react";
import { IconDots, IconGridDots, IconRectangle, IconSquare, IconSun } from "@tabler/icons-react";
import type {
  AttributeDefinition,
  CardFace,
  CardFaceStyle,
  CardSide,
  ComponentDefinition,
  EntityId,
  FacePattern,
  JsonValue,
  Project,
  Seat,
} from "@web-bg/engine";

import { cardColors } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import { PiecePicture } from "../PiecePicture.js";
import type { Scheme } from "../../theme/tokens.js";
import {
  ColorField,
  FieldGroup,
  LongTextField,
  NumberField,
  PictureChoice,
  SwitchField,
  TextField,
} from "../fields/Fields.js";
import type { FieldProps } from "../fields/Fields.js";
import { pieceDisplayName, zoneDisplayName } from "../tree/actions.js";

export function iconDisplayName(icon: { id: EntityId; name: string }): string {
  return icon.name;
}

export function pieceOptions(project: Project) {
  return project.componentDefinitions.map((piece) => ({
    value: piece.id,
    label: pieceDisplayName(project, piece.id),
  }));
}

export function zoneOptions(project: Project) {
  return project.zoneDefinitions.map((zone) => ({
    value: zone.id,
    label: zoneDisplayName(project, zone.id),
  }));
}

export function seatOptions(seats: readonly Seat[]) {
  return [
    { value: "", label: "No player" },
    ...seats.map((seat) => ({ value: seat.id, label: seat.displayName })),
  ];
}

export function commonValue<T>(values: readonly T[]): { value: T | null; mixed: boolean } {
  if (values.length === 0) return { value: null, mixed: false };
  const first = values[0]!;
  const mixed = values.some((value) => JSON.stringify(value) !== JSON.stringify(first));
  return { value: mixed ? null : first, mixed };
}

export function AdvancedId({ id, onEndEdit }: { id: EntityId; onEndEdit: () => void }) {
  return (
    <TextField
      label="Internal ID"
      value={id}
      readOnly
      onChange={() => null}
      onEndEdit={onEndEdit}
    />
  );
}

export function JsonValueField({
  label,
  value,
  onChange,
  onEndEdit,
  mixed = false,
}: FieldProps & {
  value: JsonValue;
  onChange: (value: JsonValue) => string | null;
  mixed?: boolean;
}) {
  return (
    <LongTextField
      label={label}
      value={JSON.stringify(value, null, 2)}
      mixed={mixed}
      onEndEdit={onEndEdit}
      onChange={(text) => {
        try {
          const parsed = JSON.parse(text) as JsonValue;
          return onChange(parsed);
        } catch {
          return "Enter valid JSON.";
        }
      }}
    />
  );
}

export function AttributeValueField({
  attribute,
  value,
  onChange,
  onEndEdit,
  mixed = false,
}: {
  attribute: AttributeDefinition;
  value: JsonValue;
  onChange: (value: JsonValue) => string | null;
  onEndEdit: () => void;
  mixed?: boolean;
}) {
  if (attribute.type === "number") {
    return (
      <NumberField
        label={attribute.name}
        value={typeof value === "number" ? value : null}
        mixed={mixed}
        onEndEdit={onEndEdit}
        {...(attribute.optional === true
          ? { onEmpty: () => onChange(null) }
          : {})}
        onChange={(next) => onChange(next)}
      />
    );
  }
  if (attribute.type === "boolean") {
    return (
      <SwitchField
        label={attribute.name}
        value={value === true}
        mixed={mixed}
        onEndEdit={onEndEdit}
        onChange={(next) => onChange(next)}
      />
    );
  }
  if (attribute.type === "json") {
    return (
      <JsonValueField
        label={attribute.name}
        value={value}
        mixed={mixed}
        onEndEdit={onEndEdit}
        onChange={onChange}
      />
    );
  }
  return (
    <TextField
      label={attribute.name}
      value={typeof value === "string" ? value : ""}
      mixed={mixed}
      onEndEdit={onEndEdit}
      onChange={(next) => onChange(next)}
    />
  );
}

const patterns = [
  { value: "plain", label: "Plain", icon: IconSquare },
  { value: "lattice", label: "Lattice", icon: IconGridDots },
  { value: "stripes", label: "Stripes", icon: IconRectangle },
  { value: "dots", label: "Dots", icon: IconDots },
  { value: "rays", label: "Rays", icon: IconSun },
];

export function CardPaperFields({
  definition,
  project,
  side,
  face,
  faces,
  scheme,
  onChange,
  onEndEdit,
  prefix = "Paper",
  footer,
}: {
  definition: ComponentDefinition;
  project: Project;
  side: CardSide;
  face: CardFace;
  faces?: readonly CardFace[];
  scheme: Scheme;
  onChange: (style: Partial<CardFaceStyle>) => string | null;
  onEndEdit: () => void;
  prefix?: string;
  footer?: ReactNode;
}) {
  const fallbackBackground = cardColors.background;
  const fallbackAccent = tokens.schemes[scheme].accent;
  const faceList = faces ?? [face];
  const background = commonValue(
    faceList.map((item) => item.style?.background ?? fallbackBackground),
  );
  const accent = commonValue(faceList.map((item) => item.style?.accent ?? fallbackAccent));
  const pattern = commonValue(
    faceList.map((item) => item.style?.pattern ?? ("plain" as FacePattern)),
  );
  const baseFace = faceList[0]!;
  // Only the paper is shown, without what is printed on it.
  const blank = { ...definition, attributes: [] };
  const noFaces = { ...project, cardLayouts: [] };
  const patternOptions = patterns.map((option) => ({
    ...option,
    picture: (
      <PiecePicture
        definition={blank}
        project={noFaces}
        scheme={scheme}
        side={side}
        face={{
          ...baseFace,
          title: "",
          text: "",
          image: null,
          style: {
            background: baseFace.style?.background ?? fallbackBackground,
            accent: baseFace.style?.accent ?? fallbackAccent,
            pattern: option.value as FacePattern,
          },
        }}
      />
    ),
  }));
  return (
    <FieldGroup title={prefix}>
      <ColorField
        label="Background"
        value={background.value ?? fallbackBackground}
        mixed={background.mixed}
        scheme={scheme}
        onEndEdit={onEndEdit}
        onChange={(background) => onChange({ background })}
      />
      <ColorField
        label="Second colour"
        value={accent.value ?? fallbackAccent}
        mixed={accent.mixed}
        scheme={scheme}
        onEndEdit={onEndEdit}
        onChange={(accent) => onChange({ accent })}
      />
      <PictureChoice
        label="Pattern"
        value={pattern.value ?? "plain"}
        mixed={pattern.mixed}
        options={patternOptions}
        onEndEdit={onEndEdit}
        onChange={(pattern) => onChange({ pattern: pattern as FacePattern })}
      />
      {footer}
    </FieldGroup>
  );
}
