import { ActionIcon, Button, Group, Text, UnstyledButton } from "@mantine/core";
import { IconArrowDown, IconArrowUp } from "@tabler/icons-react";
import type { CardFaceStyle } from "@web-bg/engine";

import { useDesign } from "../context.js";
import { moveRegion, renameCardFace, setPaper, setPaperForAll } from "../edits/cardFaces.js";
import { majorityPaper, storedPaperKey } from "../cardFace/paper.js";
import { addCardFacePicture, setCardFacePicture } from "../edits/pictures.js";
import { FieldGroup, TextField } from "../fields/Fields.js";
import { PictureField } from "../fields/PictureField.js";
import { regionLabel } from "../cardFace/labels.js";
import { regionIcons } from "../cardFace/icons.js";
import { exampleCardDefinition, faceUsers } from "../cardFace/data.js";
import { CardPaperFields } from "./shared.js";
import styles from "./CardFaceInspector.module.css";

export function CardFaceInspector() {
  const { project, selection, select, edit, endEdit, scheme, cardSide, onRegionHoverChange } =
    useDesign();
  if (selection.kind !== "cardFace") return null;
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === selection.id);
  if (face === undefined) return null;
  const faceId = face.id;
  const users = faceUsers(project, faceId, cardSide);
  const allUsers = faceUsers(project, faceId);
  const definition = users[0] ?? exampleCardDefinition(project, face, cardSide);
  const cardFace =
    definition.appearance?.kind === "card" ? definition.appearance[cardSide] : undefined;
  const faces = users.flatMap((piece) =>
    piece.appearance?.kind === "card" ? [piece.appearance[cardSide]] : [],
  );
  const common = majorityPaper(project, faceId, cardSide);
  const ownCount = users.filter(
    (piece) =>
      piece.appearance?.kind === "card" &&
      storedPaperKey(piece.appearance[cardSide]) !== common?.key,
  ).length;
  const picture = cardFace?.image ?? "";
  const pictureMixed = faces.some((face) => (face.image ?? "") !== picture);

  function changePaper(patch: Partial<CardFaceStyle>): string | null {
    if (users.length === 0 || cardFace === undefined) return "No cards use this face on this side.";
    const key = Object.keys(patch)[0] ?? "paper";
    return edit(
      (current) => setPaper(current, faceId, cardSide, patch, scheme),
      `card-paper-${key}`,
    );
  }

  function changePicture(value: string): string | null {
    return edit(
      (current) => setCardFacePicture(current, faceId, cardSide, value),
      "card-face-picture",
    );
  }

  function importPicture(picture: Parameters<typeof addCardFacePicture>[3]): string | null {
    return edit(
      (current) => addCardFacePicture(current, faceId, cardSide, picture),
      "card-face-picture-file",
    );
  }

  function usePaperForAll(): void {
    edit((current) => setPaperForAll(current, faceId, cardSide), "card-paper-for-all");
  }

  return (
    <>
      <FieldGroup title="Card face">
        <TextField
          id="card-face-name"
          label="Name"
          value={face.name}
          onEndEdit={endEdit}
          onChange={(name) =>
            edit((current) => renameCardFace(current, faceId, name), "card-face-name")
          }
        />
        <Text size="sm">
          Used by {allUsers.length} {allUsers.length === 1 ? "card" : "cards"}
        </Text>
      </FieldGroup>
      {users.length === 0 || cardFace === undefined ? (
        <Text size="sm">No cards use this face on this side.</Text>
      ) : (
        <>
          <PictureField
            label="Picture"
            value={picture}
            mixed={pictureMixed}
            onChange={changePicture}
            onFile={importPicture}
          />
          <CardPaperFields
          definition={definition}
          project={project}
          side={cardSide}
          face={cardFace}
          faces={faces}
          scheme={scheme}
          onEndEdit={endEdit}
          onChange={changePaper}
          footer={
            ownCount > 0 ? (
              <Group gap="xs">
                <Text size="xs">{ownCount} cards have their own paper.</Text>
                <Button size="xs" variant="subtle" onClick={usePaperForAll}>
                  Use this for all
                </Button>
              </Group>
            ) : null
          }
          />
        </>
      )}
      <FieldGroup title="Regions">
        {face.regions.map((region, index) => {
          const Icon = regionIcons[region.kind];
          return (
            <Group key={region.id} wrap="nowrap" gap="xs">
              <UnstyledButton
                className={styles.regionButton}
                onClick={() => select({ kind: "region", faceId, id: region.id })}
                onMouseEnter={() => onRegionHoverChange({ kind: "region", faceId, id: region.id })}
                onMouseLeave={() => onRegionHoverChange(null)}
                onFocus={() => onRegionHoverChange({ kind: "region", faceId, id: region.id })}
                onBlur={() => onRegionHoverChange(null)}
              >
                <Group gap="xs" wrap="nowrap">
                  <Icon size={16} />
                  <span>{regionLabel(project, region)}</span>
                </Group>
              </UnstyledButton>
              <ActionIcon
                aria-label="Move region up"
                variant="subtle"
                disabled={index === 0}
                onClick={() =>
                  edit(
                    (current) => moveRegion(current, faceId, region.id, "left"),
                    "card-region-order",
                  )
                }
              >
                <IconArrowUp size={16} />
              </ActionIcon>
              <ActionIcon
                aria-label="Move region down"
                variant="subtle"
                disabled={index === face.regions.length - 1}
                onClick={() =>
                  edit(
                    (current) => moveRegion(current, faceId, region.id, "right"),
                    "card-region-order",
                  )
                }
              >
                <IconArrowDown size={16} />
              </ActionIcon>
            </Group>
          );
        })}
      </FieldGroup>
    </>
  );
}
