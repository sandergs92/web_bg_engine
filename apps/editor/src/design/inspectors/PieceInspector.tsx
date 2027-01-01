import { useEffect, useState } from "react";
import { Button, Group, Text } from "@mantine/core";
import {
  IconCircle,
  IconCircleDashed,
  IconCube,
  IconCrown,
  IconCylinder,
  IconMeeple,
  IconPaw,
  IconPlus,
  IconSquare,
} from "@tabler/icons-react";
import { SYMBOL_NAMES } from "@web-bg/engine";
import type {
  CardFace,
  CardFaceStyle,
  CardSide,
  ComponentAppearance,
  ComponentDefinition,
  ComponentStateLook,
  EntityId,
  Project,
} from "@web-bg/engine";

import { tokens } from "../../theme/tokens.js";
import { tablePalette } from "../../theme/palette.js";
import { cardDrawing, defaultTokenAppearance } from "../../table/draw/defaults.js";
import { PiecePicture } from "../PiecePicture.js";
import { PictureField } from "../fields/PictureField.js";
import { SymbolChooser } from "../fields/SymbolChooser.js";
import { SymbolPicture } from "../cardFace/SymbolPicture.js";
import { defaultCustomShape } from "../tokenShape.js";
import { useDesign } from "../context.js";
import { EditError } from "../edit.js";
import { newId } from "../edits/common.js";
import {
  addCardSymbol,
  cardSymbolParts,
  cardSymbolReference,
  changeCardSymbol,
  patchCardPaper,
  removeCardSymbol,
  setCardFace,
  setCardPaper,
  updateCardAppearance,
} from "../edits/cardFaces.js";
import {
  givePieceStateToAll,
  removePieceState,
  renamePieceState,
  setPieceStateLook,
  setPieceStateSide,
  updatePiece,
} from "../edits/pieces.js";
import { setCopiesOnTable } from "../edits/table.js";
import { setDieFaceSymbol } from "../edits/dieSymbols.js";
import {
  addCardPicture,
  addCardSymbolPicture,
  addPiecePicture,
  changeCardSymbolPicture,
} from "../edits/pictures.js";
import {
  Advanced,
  ColorField,
  FieldGroup,
  ListField,
  LongTextField,
  MultiSelectField,
  NumberField,
  Pair,
  PictureChoice,
  RemoveButton,
  SelectField,
  SwitchField,
  TextField,
} from "../fields/Fields.js";
import type { PictureOption } from "../fields/Fields.js";
import { CardPaperChoice } from "./CardPaperChoice.js";
import { TokenShapeEditor } from "./TokenShapeEditor.js";
import { PieceStartZone } from "./StartingPieces.js";
import { AdvancedId, AttributeValueField, commonValue, iconDisplayName } from "./shared.js";

type TokenAppearance = Extract<ComponentAppearance, { kind: "token" }>;
type DieAppearance = Extract<ComponentAppearance, { kind: "die" }>;

const shapes: readonly PictureOption[] = [
  { value: "pawn", label: "Pawn", icon: IconPaw },
  { value: "meeple", label: "Meeple", icon: IconMeeple },
  { value: "cross", label: "Cross", icon: IconPlus },
  { value: "ring", label: "Ring", icon: IconCircleDashed },
  { value: "disc", label: "Disc", icon: IconCircle },
  { value: "square", label: "Square", icon: IconSquare },
  { value: "cube", label: "Cube", icon: IconCube },
  { value: "cylinder", label: "Cylinder", icon: IconCylinder },
  { value: "crown", label: "Crown", icon: IconCrown },
];

function tokenAppearance(
  piece: ComponentDefinition,
  project: Project,
  scheme: "light" | "dark",
): TokenAppearance {
  return defaultTokenAppearance(
    piece,
    project,
    tokens.seats[scheme].map((seat) => seat.fill),
  )!;
}

function dieAppearance(piece: ComponentDefinition): DieAppearance {
  if (piece.appearance?.kind === "die") return piece.appearance;
  return {
    kind: "die",
    sideCount: 6,
    faces: Array.from({ length: 6 }, (_, index) => ({
      id: `face-${index + 1}`,
      text: String(index + 1),
      icon: null,
      value: index + 1,
    })),
  };
}

function resizeDie(project: Project, appearance: DieAppearance, sideCount: number): DieAppearance {
  const faces = [...appearance.faces];
  while (faces.length < sideCount) {
    const number = faces.length + 1;
    faces.push({
      id: newId(project, `face-${number}`),
      text: String(number),
      icon: null,
      value: number,
    });
  }
  return { ...appearance, sideCount, faces: faces.slice(0, sideCount) };
}

function usePieceEditor(ids: readonly EntityId[]) {
  const context = useDesign();
  function change(
    key: string,
    update: (
      current: Project,
      piece: ComponentDefinition,
    ) => Partial<ComponentDefinition> | Project,
  ): string | null {
    return context.edit((currentProject) => {
      let next = currentProject;
      for (const id of ids) {
        const piece = next.componentDefinitions.find((candidate) => candidate.id === id);
        if (piece === undefined) continue;
        const updated = update(next, piece);
        next = "componentDefinitions" in updated ? updated : updatePiece(next, id, updated);
      }
      return next;
    }, key);
  }
  return { ...context, change };
}

function PieceSize({
  pieces,
  change,
  endEdit,
}: {
  pieces: readonly ComponentDefinition[];
  change: ReturnType<typeof usePieceEditor>["change"];
  endEdit: () => void;
}) {
  const first = pieces[0]!;
  const widths = commonValue(pieces.map((piece) => piece.size.width));
  const heights = commonValue(pieces.map((piece) => piece.size.height));
  const sameCard = pieces.every((piece) => piece.type === "card");
  const preset = sameCard ? cardPreset(first.size.width, first.size.height) : "custom";
  const sizeMixed = pieces.some(
    (piece) => piece.size.width !== first.size.width || piece.size.height !== first.size.height,
  );
  const [chosen, setChosen] = useState(preset);
  useEffect(() => setChosen(preset), [preset]);
  function size(key: "width" | "height", value: number): string | null {
    return change(`piece-${key}`, (current, piece) => ({
      size: { ...piece.size, [key]: value },
    }));
  }
  return (
    <FieldGroup title="Size">
      {sameCard ? (
        <SelectField
          label="Size preset"
          value={chosen}
          mixed={sizeMixed}
          data={[
            { value: "standard", label: "Standard card" },
            { value: "large", label: "Large card" },
            { value: "custom", label: "Custom" },
          ]}
          onEndEdit={endEdit}
          onChange={(value) => {
            setChosen(value);
            if (value === "standard") {
              return change("piece-size-preset", () => ({
                size: { width: 63.5, height: 88 },
              }));
            }
            if (value === "large") {
              return change("piece-size-preset", () => ({
                size: { width: 88, height: 126 },
              }));
            }
            return null;
          }}
        />
      ) : null}
      <Pair>
        <NumberField
          label="Width"
          value={widths.value}
          mixed={widths.mixed}
          unit="mm"
          min={0.1}
          onEndEdit={endEdit}
          onChange={(value) => size("width", value)}
        />
        <NumberField
          label="Height"
          value={heights.value}
          mixed={heights.mixed}
          unit="mm"
          min={0.1}
          onEndEdit={endEdit}
          onChange={(value) => size("height", value)}
        />
      </Pair>
    </FieldGroup>
  );
}

function cardPreset(width: number, height: number): string {
  if (width === 63.5 && height === 88) return "standard";
  if (width === 88 && height === 126) return "large";
  return "custom";
}

function TokenLook({
  pieces,
  change,
  scheme,
  endEdit,
}: {
  pieces: readonly ComponentDefinition[];
  change: ReturnType<typeof usePieceEditor>["change"];
  scheme: "light" | "dark";
  endEdit: () => void;
}) {
  const { project } = useDesign();
  const appearances = pieces.map((piece) => tokenAppearance(piece, project, scheme));
  const shape = commonValue(appearances.map((appearance) => appearance.shape));
  const color = commonValue(appearances.map((appearance) => appearance.color));
  const base = appearances[0]!;
  const options: PictureOption[] = [
    ...shapes.map((option) => ({
      ...option,
      picture: (
        <PiecePicture
          definition={pieces[0]!}
          project={project}
          scheme={scheme}
          token={{
            ...base,
            shape: option.value as TokenAppearance["shape"],
            customShape: null,
          }}
        />
      ),
    })),
    {
      value: "custom",
      label: "Free shape",
      picture: (
        <PiecePicture
          definition={pieces[0]!}
          project={project}
          scheme={scheme}
          token={{
            ...base,
            shape: "custom",
            customShape: base.customShape ?? defaultCustomShape,
          }}
        />
      ),
    },
  ];
  function updateShape(value: string): string | null {
    return change("token-shape", (current, piece) => {
      const appearance = tokenAppearance(piece, current, scheme);
      return {
        appearance: {
          ...appearance,
          shape: value as TokenAppearance["shape"],
          customShape: value === "custom" ? (appearance.customShape ?? defaultCustomShape) : null,
        },
      };
    });
  }
  return (
    <FieldGroup title="Look">
      <PictureChoice
        label="Shape"
        value={shape.value ?? appearances[0]!.shape}
        mixed={shape.mixed}
        options={options}
        onEndEdit={endEdit}
        onChange={updateShape}
      />
      <ColorField
        label="Colour"
        value={color.value ?? appearances[0]!.color}
        mixed={color.mixed}
        scheme={scheme}
        onEndEdit={endEdit}
        onChange={(colorValue) =>
          change("token-color", (current, piece) => ({
            appearance: {
              ...tokenAppearance(piece, current, scheme),
              color: colorValue,
            },
          }))
        }
      />
      {appearances.every((appearance) => appearance.shape === "custom") ? (
        <TokenShapeEditor pieces={pieces} scheme={scheme} />
      ) : null}
    </FieldGroup>
  );
}

function DieLook({
  pieces,
  change,
  endEdit,
}: {
  pieces: readonly ComponentDefinition[];
  change: ReturnType<typeof usePieceEditor>["change"];
  endEdit: () => void;
}) {
  const appearances = pieces.map(dieAppearance);
  const sides = commonValue(appearances.map((appearance) => appearance.sideCount));
  const faceCount = Math.max(...appearances.map((appearance) => appearance.faces.length));

  function chooseFaceSymbol(index: number, reference: string): string | null {
    return change("die-face-symbol", (current, piece) =>
      setDieFaceSymbol(current, piece.id, index, reference),
    );
  }

  function importFaceSymbol(
    index: number,
    picture: Parameters<typeof setDieFaceSymbol>[4],
  ): string | null {
    return change("die-face-symbol-picture", (current, piece) =>
      setDieFaceSymbol(current, piece.id, index, "", picture),
    );
  }
  function setSides(value: number): string | null {
    return change("die-sides", (current, piece) => ({
      appearance: resizeDie(current, dieAppearance(piece), value),
    }));
  }
  function removeFace(index: number): string | null {
    return change("die-remove-face", (current, piece) => {
      const appearance = dieAppearance(piece);
      const faces = appearance.faces.filter((face, itemIndex) => itemIndex !== index);
      if (faces.length < 2) throw new EditError("A die needs at least two faces.");
      return { appearance: { ...appearance, sideCount: faces.length, faces } };
    });
  }
  return (
    <FieldGroup title="Look">
      <NumberField
        label="Number of sides"
        value={sides.value}
        mixed={sides.mixed}
        min={2}
        max={20}
        allowDecimal={false}
        onEndEdit={endEdit}
        onChange={setSides}
      />
      <ListField
        title="Faces"
        addLabel="Add a face"
        onAdd={() =>
          setSides(Math.max(...appearances.map((appearance) => appearance.sideCount)) + 1)
        }
      >
        {Array.from({ length: faceCount }, (_, index) => {
          const face = appearances
            .map((appearance) => appearance.faces[index])
            .find((candidate) => candidate !== undefined);
          const texts = commonValue(
            appearances.map((appearance) => appearance.faces[index]?.text ?? ""),
          );
          const symbols = commonValue(
            pieces.map((piece, pieceIndex) => {
              const currentFace = appearances[pieceIndex]?.faces[index];
              const icon = piece.icons.find((candidate) => candidate.id === currentFace?.icon);
              return icon === undefined ? "" : cardSymbolReference(icon);
            }),
          );
          return (
            <Group key={face?.id ?? `face-${index}`} align="flex-end" wrap="wrap">
              <TextField
                label={`Face ${index + 1}`}
                value={texts.value ?? face?.text ?? ""}
                mixed={texts.mixed}
                onEndEdit={endEdit}
                onChange={(text) =>
                  change("die-face-text", (current, piece) => {
                    const appearance = dieAppearance(piece);
                    return {
                      appearance: {
                        ...appearance,
                        faces: appearance.faces.map((candidate, itemIndex) =>
                          itemIndex === index ? { ...candidate, text } : candidate,
                        ),
                      },
                    };
                  })
                }
              />
              <SymbolChooser
                label={`Face ${index + 1} symbol`}
                value={symbols.value ?? ""}
                mixed={symbols.mixed}
                allowEmpty
                onEndEdit={endEdit}
                onChange={(reference) => chooseFaceSymbol(index, reference)}
                onFile={(picture) => importFaceSymbol(index, picture)}
              />
              <RemoveButton label={`Remove face ${index + 1}`} onClick={() => removeFace(index)} />
            </Group>
          );
        })}
      </ListField>
    </FieldGroup>
  );
}

function CardLook({
  pieces,
  change,
  scheme,
  endEdit,
}: {
  pieces: readonly ComponentDefinition[];
  change: ReturnType<typeof usePieceEditor>["change"];
  scheme: "light" | "dark";
  endEdit: () => void;
}) {
  const { project, edit } = useDesign();
  const drawings = pieces.map((piece) => ({
    piece,
    front: cardDrawing(piece, project, {}, "front")?.face,
    back: cardDrawing(piece, project, {}, "back")?.face,
  }));
  if (drawings.some((drawing) => drawing.front === undefined || drawing.back === undefined)) {
    return null;
  }
  const faces = drawings as {
    piece: ComponentDefinition;
    front: CardFace;
    back: CardFace;
  }[];
  const first = faces[0]!;
  const faceChoice = (piece: ComponentDefinition, layoutId: string): string => {
    if (piece.appearance?.kind !== "card") return "automatic";
    const layout = (project.cardLayouts ?? []).find((candidate) => candidate.id === layoutId);
    return (layout as { automatic?: boolean } | undefined)?.automatic === true
      ? "automatic"
      : layoutId;
  };
  const frontLayout = commonValue(
    faces.map((drawing) => faceChoice(drawing.piece, drawing.front.layoutId)),
  );
  const backLayout = commonValue(
    faces.map((drawing) => faceChoice(drawing.piece, drawing.back.layoutId)),
  );
  const title = commonValue(faces.map((drawing) => drawing.front.title));
  const text = commonValue(faces.map((drawing) => drawing.front.text));
  const backTitle = commonValue(faces.map((drawing) => drawing.back.title));
  const backText = commonValue(faces.map((drawing) => drawing.back.text));
  const frontImage = commonValue(faces.map((drawing) => drawing.front.image ?? ""));
  const backImage = commonValue(faces.map((drawing) => drawing.back.image ?? ""));
  const faceOptions = [
    { value: "automatic", label: "Automatic" },
    ...(project.cardLayouts ?? [])
      .filter((layout) => (layout as { automatic?: boolean }).automatic !== true)
      .map((face) => ({ value: face.id, label: face.name })),
  ];
  function changeFace(side: CardSide, layoutId: string): string | null {
    return change("card-face", (current, currentPiece) =>
      setCardFace(current, currentPiece.id, side, layoutId),
    );
  }

  function changeImage(side: CardSide, image: string): string | null {
    return change("card-image", (current, currentPiece) =>
      updateCardAppearance(current, currentPiece.id, (appearance) => ({
        ...appearance,
        [side]: { ...appearance[side], image: image === "" ? null : image },
      })),
    );
  }

  function importImage(side: CardSide, picture: Parameters<typeof addCardPicture>[3]) {
    return change("card-image-file", (current, currentPiece) =>
      addCardPicture(current, currentPiece.id, side, picture),
    );
  }

  function changePaper(side: CardSide, style: Partial<CardFaceStyle> | null): string | null {
    return change("card-paper", (current, currentPiece) =>
      style === null
        ? setCardPaper(current, currentPiece.id, side, null)
        : patchCardPaper(current, currentPiece.id, side, style, scheme),
    );
  }

  function changeTitle(titleValue: string): string | null {
    return change("card-title", (current, currentPiece) =>
      updateCardAppearance(current, currentPiece.id, (appearance) => ({
        ...appearance,
        front: { ...appearance.front, title: titleValue },
      })),
    );
  }

  function changeText(textValue: string): string | null {
    return change("card-text", (current, currentPiece) =>
      updateCardAppearance(current, currentPiece.id, (appearance) => ({
        ...appearance,
        front: { ...appearance.front, text: textValue },
      })),
    );
  }

  function changeBackTitle(titleValue: string): string | null {
    return change("card-back-title", (current, currentPiece) =>
      updateCardAppearance(current, currentPiece.id, (appearance) => ({
        ...appearance,
        back: { ...appearance.back, title: titleValue },
      })),
    );
  }

  function changeBackText(textValue: string): string | null {
    return change("card-back-text", (current, currentPiece) =>
      updateCardAppearance(current, currentPiece.id, (appearance) => ({
        ...appearance,
        back: { ...appearance.back, text: textValue },
      })),
    );
  }

  const ids = pieces.map((piece) => piece.id);
  function addSymbol(reference: string, side: CardSide = "front"): string | null {
    return edit((current) => {
      const parts = cardSymbolParts(current, reference);
      return addCardSymbol(current, ids, parts.name, side, parts.picture);
    }, "card-add-symbol");
  }
  function removeSymbol(reference: string): string | null {
    return edit((current) => {
      const parts = cardSymbolParts(current, reference);
      return removeCardSymbol(current, ids, parts.name, parts.picture);
    }, "card-remove-symbol");
  }
  function importSymbol(
    picture: Parameters<typeof addCardSymbolPicture>[2],
    side: CardSide,
  ): string | null {
    return edit(
      (current) => addCardSymbolPicture(current, ids, picture, side),
      "card-add-symbol-picture",
    );
  }
  function changeSymbol(oldReference: string, newReference: string): string | null {
    return edit(
      (current) => changeCardSymbol(current, ids, oldReference, newReference),
      "card-change-symbol",
    );
  }
  function changeSymbolPicture(
    oldReference: string,
    picture: Parameters<typeof changeCardSymbolPicture>[3],
  ): string | null {
    return edit(
      (current) => changeCardSymbolPicture(current, ids, oldReference, picture),
      "card-change-symbol-picture",
    );
  }
  function symbolLabel(reference: string): string {
    if (SYMBOL_NAMES.some((symbol) => symbol === reference)) return reference;
    if (reference.startsWith("asset:")) return cardSymbolParts(project, reference).name;
    if (project.assets?.some((asset) => asset.name === reference) === true) return reference;
    return "Own symbol";
  }
  function symbolButtonLabel(reference: string): string {
    const name = symbolLabel(reference);
    if (!SYMBOL_NAMES.some((symbol) => symbol === reference)) return name;
    return `${name[0]!.toUpperCase()}${name.slice(1)}`;
  }
  function removeLabel(reference: string): string {
    const own =
      !SYMBOL_NAMES.some((symbol) => symbol === reference) &&
      !reference.startsWith("asset:") &&
      project.assets?.some((asset) => asset.name === reference) !== true;
    return own ? "Remove own symbol" : `Remove symbol ${symbolLabel(reference)}`;
  }

  function symbolFields(side: CardSide, addLabel: string) {
    const references = [
      ...new Set(
        pieces.flatMap((piece) => {
          const appearance = piece.appearance;
          if (appearance?.kind !== "card") return [];
          return appearance[side].icons.flatMap((iconId) => {
            const icon = piece.icons.find((candidate) => candidate.id === iconId);
            return icon === undefined ? [] : [cardSymbolReference(icon)];
          });
        }),
      ),
    ];
    return (
      <ListField
        title={side === "front" ? "Symbols" : "Back symbols"}
        empty={references.length === 0 ? "No symbols." : undefined}
      >
        {references.map((reference) => {
          const matching = pieces.filter((piece) => {
            const appearance = piece.appearance;
            return (
              appearance?.kind === "card" &&
              piece.icons.some(
                (icon) =>
                  cardSymbolReference(icon) === reference &&
                  appearance[side].icons.includes(icon.id),
              )
            );
          });
          const partial = matching.length < pieces.length;
          return (
            <Group key={reference} align="flex-end" wrap="wrap">
              <SymbolChooser
                label={symbolButtonLabel(reference)}
                value={reference}
                preview={
                  <SymbolPicture
                    name={reference}
                    color={tablePalette(scheme).text}
                    assetRevision={project.assets}
                  />
                }
                onEndEdit={endEdit}
                onChange={(next) => changeSymbol(reference, next)}
                onFile={(picture) => changeSymbolPicture(reference, picture)}
              />
              <Text size="sm">{symbolLabel(reference)}</Text>
              <RemoveButton
                label={removeLabel(reference)}
                onClick={() => removeSymbol(reference)}
              />
              {partial ? (
                <>
                  <Text size="xs">
                    on {matching.length} of {pieces.length}
                  </Text>
                  <Button variant="subtle" onClick={() => addSymbol(reference, side)}>
                    Give to all
                  </Button>
                </>
              ) : null}
            </Group>
          );
        })}
        <SymbolChooser
          label={addLabel}
          onEndEdit={endEdit}
          onChange={(reference) => addSymbol(reference, side)}
          onFile={(picture) => importSymbol(picture, side)}
        />
      </ListField>
    );
  }

  return (
    <>
      <FieldGroup title="Look">
        <SelectField
          label="Card face"
          value={frontLayout.value ?? "automatic"}
          mixed={frontLayout.mixed}
          data={faceOptions}
          onEndEdit={endEdit}
          onChange={(value) => changeFace("front", value)}
        />
        <SelectField
          label="Back card face"
          value={backLayout.value ?? "automatic"}
          mixed={backLayout.mixed}
          data={faceOptions}
          onEndEdit={endEdit}
          onChange={(value) => changeFace("back", value)}
        />
        <PictureField
          label="Picture on the front"
          showLabel
          value={frontImage.value ?? ""}
          mixed={frontImage.mixed}
          onChange={(value) => changeImage("front", value)}
          onFile={(picture) => importImage("front", picture)}
        />
        <PictureField
          label="Picture on the back"
          showLabel
          value={backImage.value ?? ""}
          mixed={backImage.mixed}
          onChange={(value) => changeImage("back", value)}
          onFile={(picture) => importImage("back", picture)}
        />
      </FieldGroup>
      <CardPaperChoice
        piece={first.piece}
        project={project}
        face={first.front}
        side="front"
        scheme={scheme}
        prefix="Paper"
        onEndEdit={endEdit}
        onChange={(style) => changePaper("front", style)}
      />
      <CardPaperChoice
        piece={first.piece}
        project={project}
        face={first.back}
        side="back"
        scheme={scheme}
        prefix="Back paper"
        onEndEdit={endEdit}
        onChange={(style) => changePaper("back", style)}
      />
      <FieldGroup title="Text and symbols">
        <TextField
          label="Title"
          value={title.value ?? first.front.title}
          mixed={title.mixed}
          onEndEdit={endEdit}
          onChange={changeTitle}
        />
        <LongTextField
          label="Text"
          value={text.value ?? first.front.text}
          mixed={text.mixed}
          onEndEdit={endEdit}
          onChange={changeText}
        />
        <TextField
          label="Back title"
          value={backTitle.value ?? first.back.title}
          mixed={backTitle.mixed}
          onEndEdit={endEdit}
          onChange={changeBackTitle}
        />
        <LongTextField
          label="Back text"
          value={backText.value ?? first.back.text}
          mixed={backText.mixed}
          onEndEdit={endEdit}
          onChange={changeBackText}
        />
        {symbolFields("front", "Add a symbol")}
        {symbolFields("back", "Add a back symbol")}
      </FieldGroup>
    </>
  );
}

function BoardLook({
  pieces,
  change,
}: {
  pieces: readonly ComponentDefinition[];
  change: ReturnType<typeof usePieceEditor>["change"];
}) {
  const image = commonValue(
    pieces.map((piece) => (piece.appearance?.kind === "board" ? piece.appearance.image : "")),
  );
  return (
    <FieldGroup title="Look">
      <PictureField
        label="Picture"
        value={image.value ?? ""}
        mixed={image.mixed}
        onChange={(value) =>
          change("board-picture", () => ({
            appearance: { kind: "board", image: value },
          }))
        }
        onFile={(picture) =>
          change("board-picture-file", (current, piece) =>
            addPiecePicture(current, piece.id, picture),
          )
        }
      />
    </FieldGroup>
  );
}

function States({
  pieces,
  endEdit,
}: {
  pieces: readonly ComponentDefinition[];
  endEdit: () => void;
}) {
  const { edit, project, scheme } = useDesign();
  const ids = pieces.map((piece) => piece.id);
  const stateNames = [
    ...new Set(pieces.flatMap((piece) => piece.states.map((state) => state.name))),
  ];
  function statesNamed(name: string) {
    return pieces
      .map((piece) => piece.states.find((state) => state.name === name))
      .filter((state): state is ComponentDefinition["states"][number] => state !== undefined);
  }
  function add(name: string, side: "front" | "back"): string | null {
    return edit((current) => givePieceStateToAll(current, ids, name, side), "piece-state-add");
  }
  function nextStateName(): string {
    let number = stateNames.length + 1;
    let name = `State ${number}`;
    while (stateNames.includes(name)) {
      number += 1;
      name = `State ${number}`;
    }
    return name;
  }
  return (
    <ListField
      title="Sides and states"
      addLabel="Add a state"
      onAdd={() => add(nextStateName(), "front")}
    >
      {stateNames.map((name, index) => {
        const matching = statesNamed(name);
        const sides = commonValue(matching.map((state) => state.side ?? "front"));
        const partial = matching.length < pieces.length;
        const look = commonValue(matching.map((state) => state.look ?? "normal"));
        return (
          <Group key={name} align="flex-end" wrap="wrap">
            <TextField
              label={`State ${index + 1}`}
              value={name}
              onEndEdit={endEdit}
              onChange={(next) =>
                edit((current) => renamePieceState(current, ids, name, next), "piece-state-name")
              }
            />
            <SelectField
              label="Shows"
              value={sides.value ?? "front"}
              mixed={sides.mixed}
              data={[
                { value: "front", label: "Front" },
                { value: "back", label: "Back" },
              ]}
              onEndEdit={endEdit}
              onChange={(side) =>
                edit(
                  (current) => setPieceStateSide(current, ids, name, side as "front" | "back"),
                  "piece-state-side",
                )
              }
            />
            <PictureChoice
              label="Looks"
              value={look.value ?? "normal"}
              mixed={look.mixed}
              options={(["normal", "faded", "turned"] as const).map((value) => ({
                value,
                label: value === "normal" ? "Normal" : value === "faded" ? "Faded" : "Turned",
                picture: (
                  <PiecePicture
                    definition={
                      pieces.find((piece) =>
                        piece.states.some((state) => state.name === name),
                      )!
                    }
                    project={project}
                    scheme={scheme}
                    look={value}
                  />
                ),
              }))}
              onEndEdit={endEdit}
              onChange={(next) =>
                edit(
                  (current) => setPieceStateLook(current, ids, name, next as ComponentStateLook),
                  "piece-state-look",
                )
              }
            />
            <RemoveButton
              label={`Remove state ${name}`}
              onClick={() =>
                edit((current) => removePieceState(current, ids, name), "piece-state-remove")
              }
            />
            {partial ? (
              <>
                <Text size="xs">
                  on {matching.length} of {pieces.length}
                </Text>
                <Button variant="subtle" onClick={() => add(name, sides.value ?? "front")}>
                  Give to all
                </Button>
              </>
            ) : null}
          </Group>
        );
      })}
    </ListField>
  );
}

function Details({
  pieces,
  change,
  endEdit,
}: {
  pieces: readonly ComponentDefinition[];
  change: ReturnType<typeof usePieceEditor>["change"];
  endEdit: () => void;
}) {
  const attributes = pieces
    .flatMap((piece) => piece.attributes)
    .filter((attribute) => attribute.type !== "json")
    .filter(
      (attribute, index, all) =>
        all.findIndex((candidate) => candidate.id === attribute.id) === index,
    );
  return (
    <FieldGroup title="Details">
      {attributes.length === 0 ? <Text size="sm">No details.</Text> : null}
      {attributes.map((attribute) => {
        const values = pieces.map(
          (piece) =>
            piece.attributes.find((candidate) => candidate.id === attribute.id)?.defaultValue ??
            null,
        );
        const value = commonValue(values);
        const missing = pieces.some(
          (piece) => !piece.attributes.some((candidate) => candidate.id === attribute.id),
        );
        return (
          <AttributeValueField
            key={attribute.id}
            attribute={attribute}
            value={value.mixed || missing ? attribute.defaultValue : values[0]!}
            mixed={value.mixed || missing}
            onEndEdit={endEdit}
            onChange={(next) =>
              change("piece-attribute", (current, piece) => ({
                attributes: piece.attributes.some((candidate) => candidate.id === attribute.id)
                  ? piece.attributes.map((candidate) =>
                      candidate.id === attribute.id
                        ? { ...candidate, defaultValue: next }
                        : candidate,
                    )
                  : [...piece.attributes, { ...attribute, defaultValue: next }],
              }))
            }
          />
        );
      })}
    </FieldGroup>
  );
}

function Copies({
  pieces,
  layoutId,
  edit,
  endEdit,
}: {
  pieces: readonly ComponentDefinition[];
  layoutId: EntityId;
  edit: ReturnType<typeof useDesign>["edit"];
  endEdit: () => void;
}) {
  const { project } = useDesign();
  const counts = commonValue(
    pieces.map(
      (piece) =>
        project.layouts
          .find((layout) => layout.id === layoutId)
          ?.components.filter((instance) => instance.definitionId === piece.id).length ?? 0,
    ),
  );
  return (
    <FieldGroup title="Copies and starting place">
      <NumberField
        label="Copies"
        value={counts.value}
        mixed={counts.mixed}
        min={0}
        allowDecimal={false}
        onEndEdit={endEdit}
        onChange={(count) =>
          edit(
            (current) =>
              pieces.reduce(
                (next, piece) => setCopiesOnTable(next, layoutId, piece.id, count),
                current,
              ),
            "piece-copies",
          )
        }
      />
      <PieceStartZone pieceIds={pieces.map((piece) => piece.id)} />
    </FieldGroup>
  );
}

function PieceAdvanced({
  piece,
  pieces,
  change,
  endEdit,
}: {
  piece: ComponentDefinition;
  pieces: readonly ComponentDefinition[];
  change: ReturnType<typeof usePieceEditor>["change"];
  endEdit: () => void;
}) {
  const { project } = useDesign();
  const quantities = commonValue(pieces.map((candidate) => candidate.quantity));
  const vocabulary = project.vocabulary.map((entry) => ({
    value: entry.id,
    label: entry.term,
  }));
  const traits = commonValue(pieces.map((candidate) => candidate.traits));
  const keywords = commonValue(pieces.map((candidate) => candidate.keywords));
  const jsonAttributes = pieces
    .flatMap((candidate) => candidate.attributes)
    .filter((attribute) => attribute.type === "json")
    .filter(
      (attribute, index, attributes) =>
        attributes.findIndex((candidate) => candidate.id === attribute.id) === index,
    );
  const iconReferences = [
    ...new Set(
      pieces.flatMap((candidate) => candidate.icons.map((icon) => cardSymbolReference(icon))),
    ),
  ];
  return (
    <Advanced>
      {pieces.map((candidate) => (
        <AdvancedId key={candidate.id} id={candidate.id} onEndEdit={endEdit} />
      ))}
      <SwitchField
        label="Unlimited supply"
        value={quantities.value === null && !quantities.mixed}
        mixed={quantities.mixed}
        onEndEdit={endEdit}
        onChange={(unlimited) =>
          change("piece-supply", (current, currentPiece) => ({
            quantity: unlimited
              ? null
              : Math.max(
                  1,
                  Math.max(
                    1,
                    ...current.layouts.map(
                      (layout) =>
                        layout.components.filter((item) => item.definitionId === currentPiece.id)
                          .length,
                    ),
                  ),
                ),
          }))
        }
      />
      {quantities.value === null && !quantities.mixed ? null : (
        <NumberField
          label="Supply limit"
          value={quantities.value}
          mixed={quantities.mixed}
          min={0}
          allowDecimal={false}
          onEndEdit={endEdit}
          onChange={(quantity) => change("piece-supply", () => ({ quantity }))}
        />
      )}
      <MultiSelectField
        label="Traits"
        data={vocabulary}
        value={traits.value ?? piece.traits}
        mixed={traits.mixed}
        onEndEdit={endEdit}
        onChange={(traits) => change("piece-traits", () => ({ traits }))}
      />
      <MultiSelectField
        label="Keywords"
        data={vocabulary}
        value={keywords.value ?? piece.keywords}
        mixed={keywords.mixed}
        onEndEdit={endEdit}
        onChange={(keywords) => change("piece-keywords", () => ({ keywords }))}
      />
      <ListField
        title="JSON attributes"
        empty={jsonAttributes.length === 0 ? "No JSON attributes." : undefined}
      >
        {jsonAttributes.map((attribute) => {
          const rawValues = pieces.map(
            (candidate) =>
              candidate.attributes.find((item) => item.id === attribute.id)?.defaultValue ?? null,
          );
          const values = commonValue(rawValues);
          return (
            <AttributeValueField
              key={attribute.id}
              attribute={attribute}
              value={values.mixed ? attribute.defaultValue : rawValues[0]!}
              mixed={values.mixed}
              onEndEdit={endEdit}
              onChange={(value) =>
                change("piece-json-attribute", (current, currentPiece) => ({
                  attributes: currentPiece.attributes.some(
                    (candidate) => candidate.id === attribute.id,
                  )
                    ? currentPiece.attributes.map((candidate) =>
                        candidate.id === attribute.id
                          ? { ...candidate, defaultValue: value }
                          : candidate,
                      )
                    : [...currentPiece.attributes, { ...attribute, defaultValue: value }],
                }))
              }
            />
          );
        })}
      </ListField>
      <ListField
        title="Symbol effect links"
        empty={iconReferences.length === 0 ? "No symbol effect links." : undefined}
      >
        {iconReferences.map((reference, index) => {
          const matching = pieces
            .map((candidate) =>
              candidate.icons.find((icon) => cardSymbolReference(icon) === reference),
            )
            .filter((icon): icon is ComponentDefinition["icons"][number] => icon !== undefined);
          const first = matching[0]!;
          const effects = commonValue(matching.map((icon) => icon.effectTemplateId ?? ""));
          const actions = commonValue(matching.map((icon) => icon.actionId ?? ""));
          return (
            <Group key={reference} align="flex-end" wrap="wrap">
              <Text size="sm">{iconDisplayName(first)}</Text>
              <SelectField
                label={`Effect ${index + 1}`}
                value={effects.value ?? first.effectTemplateId ?? ""}
                mixed={effects.mixed}
                data={[
                  { value: "", label: "None" },
                  ...project.effectTemplates.map((effect) => ({
                    value: effect.id,
                    label: effect.name,
                  })),
                ]}
                onEndEdit={endEdit}
                onChange={(value) =>
                  change("piece-symbol-effect", (current, currentPiece) => ({
                    icons: currentPiece.icons.map((candidate) =>
                      cardSymbolReference(candidate) === reference
                        ? { ...candidate, effectTemplateId: value === "" ? null : value }
                        : candidate,
                    ),
                  }))
                }
              />
              <SelectField
                label={`Action ${index + 1}`}
                value={actions.value ?? first.actionId ?? ""}
                mixed={actions.mixed}
                data={[
                  { value: "", label: "None" },
                  ...project.coreActions.map((action) => ({
                    value: action.id,
                    label: action.name,
                  })),
                ]}
                onEndEdit={endEdit}
                onChange={(value) =>
                  change("piece-symbol-action", (current, currentPiece) => ({
                    icons: currentPiece.icons.map((candidate) =>
                      cardSymbolReference(candidate) === reference
                        ? { ...candidate, actionId: value === "" ? null : value }
                        : candidate,
                    ),
                  }))
                }
              />
            </Group>
          );
        })}
      </ListField>
    </Advanced>
  );
}

function SinglePieceInspector({ piece }: { piece: ComponentDefinition }) {
  const { layoutId, scheme, change, edit, endEdit } = usePieceEditor([piece.id]);
  const pieceList = [piece];
  return (
    <>
      {piece.type === "token" ? (
        <TokenLook pieces={pieceList} change={change} scheme={scheme} endEdit={endEdit} />
      ) : null}
      {piece.type === "die" ? (
        <DieLook pieces={pieceList} change={change} endEdit={endEdit} />
      ) : null}
      {piece.type === "card" ? (
        <CardLook pieces={pieceList} change={change} scheme={scheme} endEdit={endEdit} />
      ) : null}
      {piece.type === "board" ? <BoardLook pieces={pieceList} change={change} /> : null}
      <PieceSize pieces={pieceList} change={change} endEdit={endEdit} />
      <States pieces={pieceList} endEdit={endEdit} />
      <Details pieces={pieceList} change={change} endEdit={endEdit} />
      <Copies pieces={pieceList} layoutId={layoutId} edit={edit} endEdit={endEdit} />
      <PieceAdvanced piece={piece} pieces={pieceList} change={change} endEdit={endEdit} />
    </>
  );
}

function MultiPieceInspector({ pieces }: { pieces: readonly ComponentDefinition[] }) {
  const { layoutId, scheme, change, edit, endEdit } = usePieceEditor(
    pieces.map((piece) => piece.id),
  );
  const sameKind = pieces.every((piece) => piece.type === pieces[0]!.type);
  return (
    <>
      {!sameKind ? (
        <FieldGroup title="Look">
          <Text size="sm">Mixed</Text>
        </FieldGroup>
      ) : null}
      {sameKind && pieces[0]!.type === "token" ? (
        <TokenLook pieces={pieces} change={change} scheme={scheme} endEdit={endEdit} />
      ) : null}
      {sameKind && pieces[0]!.type === "die" ? (
        <DieLook pieces={pieces} change={change} endEdit={endEdit} />
      ) : null}
      {sameKind && pieces[0]!.type === "card" ? (
        <CardLook pieces={pieces} change={change} scheme={scheme} endEdit={endEdit} />
      ) : null}
      {sameKind && pieces[0]!.type === "board" ? (
        <BoardLook pieces={pieces} change={change} />
      ) : null}
      <PieceSize pieces={pieces} change={change} endEdit={endEdit} />
      <States pieces={pieces} endEdit={endEdit} />
      <Details pieces={pieces} change={change} endEdit={endEdit} />
      <Copies pieces={pieces} layoutId={layoutId} edit={edit} endEdit={endEdit} />
      <PieceAdvanced piece={pieces[0]!} pieces={pieces} change={change} endEdit={endEdit} />
    </>
  );
}

export function PieceInspector() {
  const { selection, project } = useDesign();
  if (selection.kind !== "pieces") return null;
  const pieces = selection.ids
    .map((id) => project.componentDefinitions.find((piece) => piece.id === id))
    .filter((piece): piece is ComponentDefinition => piece !== undefined);
  if (pieces.length === 0) return null;
  if (pieces.length > 1) return <MultiPieceInspector pieces={pieces} />;
  return <SinglePieceInspector piece={pieces[0]!} />;
}
