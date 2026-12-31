import { Button, Group } from "@mantine/core";
import type { CardRegionDefinition, CardRegionStyle } from "@web-bg/engine";

import { regionStyle } from "../../table/draw/defaults.js";
import { useDesign } from "../context.js";
import { PictureField } from "../fields/PictureField.js";
import { EditError } from "../edit.js";
import { deleteRegion, moveRegion, updateCardAppearance, updateRegion } from "../edits/cardFaces.js";
import { addCardFacePicture, setCardFacePicture } from "../edits/pictures.js";
import { faceUsers } from "../cardFace/data.js";
import {
  ColorField,
  FieldGroup,
  LongTextField,
  NumberField,
  Pair,
  PictureChoice,
  SegmentedField,
  SelectField,
  SliderField,
  SwitchField,
} from "../fields/Fields.js";
import type { PictureOption } from "../fields/Fields.js";
import { attributeOptions } from "../cardFace/labels.js";
import { commonValue } from "./shared.js";
import { regionIcons } from "../cardFace/icons.js";
import { ValueStylesEditor } from "./ValueStylesEditor.js";

const shows: readonly PictureOption[] = [
  { value: "title", label: "Name", icon: regionIcons.title },
  { value: "text", label: "Text", icon: regionIcons.text },
  { value: "image", label: "Picture", icon: regionIcons.image },
  { value: "icon", label: "Symbol", icon: regionIcons.icon },
  { value: "field", label: "Value", icon: regionIcons.field },
];

export function RegionInspector() {
  const { project, selection, select, edit, endEdit, scheme, cardSide } = useDesign();
  if (selection.kind !== "region") return null;
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === selection.faceId);
  const region = face?.regions.find((candidate) => candidate.id === selection.id);
  if (face === undefined || region === undefined) return null;
  const currentRegion = region;
  const faceId = face.id;
  const regionId = region.id;
  const style = regionStyle(region);
  const attributes = attributeOptions(project);
  const valueAttributes = attributeOptions(project, true);
  const index = face.regions.findIndex((candidate) => candidate.id === regionId);
  const textStyleSet = (["size", "weight", "align", "valign", "rotate"] as const).some(
    (key) => region.style?.[key] !== undefined,
  );
  const users = faceUsers(project, faceId, cardSide);
  const picture =
    users[0]?.appearance?.kind === "card" ? (users[0].appearance[cardSide].image ?? "") : "";
  const pictureMixed = users.some(
    (piece) =>
      piece.appearance?.kind === "card" && (piece.appearance[cardSide].image ?? "") !== picture,
  );
  const ownText = commonValue(
    users.map((piece) =>
      piece.appearance?.kind === "card" ? piece.appearance[cardSide].text : "",
    ),
  );
  const hasClauses = users.some((piece) => piece.clauses.length > 0);

  function changeOwnText(text: string): string | null {
    return edit(
      (current) =>
        users.reduce(
          (next, piece) =>
            updateCardAppearance(next, piece.id, (appearance) => ({
              ...appearance,
              [cardSide]: { ...appearance[cardSide], text },
            })),
          current,
        ),
      "region-own-text",
    );
  }

  function change(patch: Partial<CardRegionDefinition>, key: string): string | null {
    return edit((current) => updateRegion(current, faceId, regionId, patch), key);
  }

  function changeStyle(patch: Partial<CardRegionStyle>, key: string): string | null {
    return edit((current) => {
      const currentFace = (current.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
      const currentRegion = currentFace?.regions.find((candidate) => candidate.id === regionId);
      if (currentRegion === undefined) throw new EditError("Choose a region to edit.");
      const next = { ...(currentRegion.style ?? {}), ...patch };
      if (patch.color === "") delete next.color;
      if (patch.colorBy === "") delete next.colorBy;
      if (patch.fill === false) delete next.fill;
      return updateRegion(current, faceId, regionId, { style: next });
    }, key);
  }

  function resetTextStyle(): string | null {
    return edit((current) => {
      const currentFace = (current.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
      const currentRegion = currentFace?.regions.find((candidate) => candidate.id === regionId);
      if (currentRegion === undefined) throw new EditError("Choose a region to edit.");
      const next = { ...(currentRegion.style ?? {}) };
      for (const key of ["size", "weight", "align", "valign", "rotate"] as const) {
        delete next[key];
      }
      return updateRegion(current, faceId, regionId, { style: next });
    }, "region-text-reset");
  }

  function changePicture(value: string): string | null {
    return edit(
      (current) => setCardFacePicture(current, faceId, cardSide, value),
      "region-picture",
    );
  }

  function importPicture(picture: Parameters<typeof addCardFacePicture>[3]): string | null {
    return edit(
      (current) => addCardFacePicture(current, faceId, cardSide, picture),
      "region-picture-file",
    );
  }

  function changeKind(kind: CardRegionDefinition["kind"]): string | null {
    const attribute =
      kind === "field"
        ? (currentRegion.fieldAttributeId ?? valueAttributes[0]?.value ?? null)
        : null;
    if (kind === "field" && attribute === null) return "No card has that attribute.";
    return change({ kind, fieldAttributeId: attribute }, "region-kind");
  }

  function changeColourMode(mode: string): string | null {
    if (mode === "fixed") return changeStyle({ colorBy: "" }, "region-colour-mode");
    const attribute = currentRegion.style?.colorBy ?? attributes[0]?.value ?? "";
    if (attribute === "") return "No card has that attribute.";
    return changeStyle({ colorBy: attribute }, "region-colour-mode");
  }

  function remove(): void {
    const message = edit((current) => deleteRegion(current, faceId, regionId), "region-delete");
    if (message === null) select({ kind: "cardFace", id: faceId });
  }

  return (
    <>
      <FieldGroup title="Shows">
        <PictureChoice
          label="What it shows"
          value={region.kind}
          options={shows}
          onEndEdit={endEdit}
          onChange={(kind) => changeKind(kind as CardRegionDefinition["kind"])}
        />
        {region.kind === "field" ? (
          <SelectField
            label="Attribute"
            value={region.fieldAttributeId}
            data={valueAttributes}
            onEndEdit={endEdit}
            onChange={(attribute) => change({ fieldAttributeId: attribute }, "region-attribute")}
          />
        ) : null}
        {region.kind === "image" && users.length > 0 ? (
          <PictureField
            label="Picture"
            value={picture}
            mixed={pictureMixed}
            onChange={changePicture}
            onFile={importPicture}
          />
        ) : null}
      </FieldGroup>
      <FieldGroup title="Position and size">
        <Pair>
          <NumberField
            label="X"
            value={region.x}
            unit="mm"
            step={0.5}
            decimalPlaces={2}
            min={0}
            onEndEdit={endEdit}
            onChange={(value) => change({ x: value }, "region-x")}
          />
          <NumberField
            label="Y"
            value={region.y}
            unit="mm"
            step={0.5}
            decimalPlaces={2}
            min={0}
            onEndEdit={endEdit}
            onChange={(value) => change({ y: value }, "region-y")}
          />
        </Pair>
        <Pair>
          <NumberField
            label="Width"
            value={region.width}
            unit="mm"
            step={0.5}
            decimalPlaces={2}
            min={0.5}
            onEndEdit={endEdit}
            onChange={(value) => change({ width: value }, "region-width")}
          />
          <NumberField
            label="Height"
            value={region.height}
            unit="mm"
            step={0.5}
            decimalPlaces={2}
            min={0.5}
            onEndEdit={endEdit}
            onChange={(value) => change({ height: value }, "region-height")}
          />
        </Pair>
      </FieldGroup>
      <FieldGroup
        title="Text"
        action={
          <Button size="xs" variant="subtle" disabled={!textStyleSet} onClick={resetTextStyle}>
            Reset
          </Button>
        }
      >
        {region.kind === "text" ? (
          <LongTextField
            label="Text"
            value={ownText.value ?? ""}
            mixed={ownText.mixed}
            {...(hasClauses ? { placeholder: "From the card's rules" } : {})}
            onEndEdit={endEdit}
            onChange={changeOwnText}
          />
        ) : null}
        {region.kind === "title" ||
        region.kind === "text" ||
        region.kind === "field" ||
        region.kind === "icon" ? (
          <SliderField
            label="Text size"
            value={style.size}
            min={1}
            max={40}
            step={0.5}
            onEndEdit={endEdit}
            onChange={(size) => changeStyle({ size }, "region-text-size")}
          />
        ) : null}
        <SwitchField
          label="Bold"
          value={style.weight === "bold"}
          onEndEdit={endEdit}
          onChange={(weight) => changeStyle({ weight: weight ? "bold" : "regular" }, "region-bold")}
        />
        <SegmentedField
          label="Horizontal"
          value={style.align}
          data={[
            { value: "left", label: "Left" },
            { value: "center", label: "Centre" },
            { value: "right", label: "Right" },
          ]}
          onEndEdit={endEdit}
          onChange={(align) => changeStyle({ align: align as typeof style.align }, "region-align")}
        />
        <SegmentedField
          label="Vertical"
          value={style.valign}
          data={[
            { value: "top", label: "Top" },
            { value: "middle", label: "Middle" },
            { value: "bottom", label: "Bottom" },
          ]}
          onEndEdit={endEdit}
          onChange={(valign) =>
            changeStyle({ valign: valign as typeof style.valign }, "region-valign")
          }
        />
        <SwitchField
          label="Upside down"
          value={region.style?.rotate === 180}
          onEndEdit={endEdit}
          onChange={(rotate) => changeStyle({ rotate: rotate ? 180 : 0 }, "region-rotate")}
        />
      </FieldGroup>
      <FieldGroup title="Colour">
        <SwitchField
          label="Fill the region"
          value={region.style?.fill === true}
          onEndEdit={endEdit}
          onChange={(fill) => changeStyle({ fill: fill ? true : false }, "region-fill")}
        />
        <SegmentedField
          label="Colour mode"
          value={region.style?.colorBy === undefined ? "fixed" : "by"}
          data={[
            { value: "fixed", label: "One colour" },
            { value: "by", label: "By a value" },
          ]}
          onEndEdit={endEdit}
          onChange={changeColourMode}
        />
        {region.style?.colorBy === undefined ? (
          <ColorField
            label="Fixed colour"
            value={region.style?.color ?? ""}
            scheme={scheme}
            allowEmpty
            placeholder="Normal text colour"
            onEndEdit={endEdit}
            onChange={(color) => changeStyle({ color }, "region-color")}
          />
        ) : (
          <>
            <SelectField
              label="Attribute"
              value={region.style.colorBy ?? ""}
              data={attributes}
              onEndEdit={endEdit}
              onChange={(attribute) => changeStyle({ colorBy: attribute }, "region-color-by")}
            />
            <ValueStylesEditor faceId={faceId} attributeId={region.style.colorBy} />
          </>
        )}
      </FieldGroup>
      {region.style?.colorBy !== region.fieldAttributeId &&
      region.kind === "field" &&
      region.fieldAttributeId !== null ? (
        <ValueStylesEditor faceId={faceId} attributeId={region.fieldAttributeId} />
      ) : null}
      <FieldGroup title="Order and delete">
        <Group gap="xs">
          <Button
            size="xs"
            variant="default"
            disabled={index <= 0}
            onClick={() =>
              edit((current) => moveRegion(current, faceId, regionId, "left"), "region-order")
            }
          >
            Move region up
          </Button>
          <Button
            size="xs"
            variant="default"
            disabled={index >= face.regions.length - 1}
            onClick={() =>
              edit((current) => moveRegion(current, faceId, regionId, "right"), "region-order")
            }
          >
            Move region down
          </Button>
        </Group>
        <Button color="danger" variant="subtle" onClick={remove}>
          Delete
        </Button>
      </FieldGroup>
    </>
  );
}
