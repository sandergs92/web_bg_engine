import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Button, Group, Text } from "@mantine/core";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type {
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentDefinition,
  EntityId,
  Size,
} from "@web-bg/engine";

import { tablePalette } from "../../theme/palette.js";
import { drawCard } from "../../table/draw/card.js";
import { useFontsReady } from "../../table/stage/useFontsReady.js";
import { useStageDrawing } from "../../table/stage/useStageDrawing.js";
import { useStageSize } from "../../table/stage/useStageSize.js";
import { Overlay } from "../canvas/Overlay.js";
import type { ScreenBox, ScreenGuides } from "../canvas/types.js";
import { useDesign } from "../context.js";
import { addCardFace, addRegion, startAutomaticRegions } from "../edits/cardFaces.js";
import type { Selection } from "../selection.js";
import { defaultCardFaceName, pieceDisplayName } from "../tree/actions.js";
import { CardFaceIcon } from "../icons.js";
import { exampleCardDefinition, faceCardSize, faceUsers } from "./data.js";
import { fitRegion, REGION_LABELS, replaceCardRegion } from "./geometry.js";
import { regionIcons } from "./icons.js";
import { useCardRegionGestures } from "./useCardRegionGestures.js";
import styles from "./CardFaceStage.module.css";

const INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const MAX_CARD_HEIGHT = 560;
/** Room below the card for the note of an automatic face. */
const NOTE_HEIGHT = 48;
const REGION_BUTTONS = [
  { label: "Name", kind: "title", icon: regionIcons.title },
  { label: "Text", kind: "text", icon: regionIcons.text },
  { label: "Picture", kind: "image", icon: regionIcons.image },
  { label: "Symbol", kind: "icon", icon: regionIcons.icon },
  { label: "Value", kind: "field", icon: regionIcons.field },
] as const;

function screenRegionBox(region: CardRegionDefinition, card: ScreenBox, scale: number): ScreenBox {
  return {
    x: card.x + region.x * scale,
    y: card.y + region.y * scale,
    width: region.width * scale,
    height: region.height * scale,
  };
}

function screenGuides(guides: ScreenGuides, card: ScreenBox, scale: number): ScreenGuides {
  return {
    vertical: guides.vertical.map((x) => card.x + x * scale),
    horizontal: guides.horizontal.map((y) => card.y + y * scale),
  };
}

function cardGeometry(size: Size, card: Size): { box: ScreenBox; scale: number } {
  const availableWidth = Math.max(0, size.width - 32);
  const availableHeight = Math.max(0, size.height - 2 * NOTE_HEIGHT);
  const ratio = card.width / Math.max(card.height, 0.001);
  let height = Math.min(MAX_CARD_HEIGHT, availableHeight);
  let width = height * ratio;
  if (width > availableWidth) {
    width = availableWidth;
    height = width / ratio;
  }
  if (height <= 0 || width <= 0 || card.height <= 0)
    return { box: { x: 0, y: 0, width: 0, height: 0 }, scale: 1 };
  return {
    box: {
      x: (size.width - width) / 2,
      y: (size.height - height) / 2,
      width,
      height,
    },
    scale: height / card.height,
  };
}

export function CardFaceStage() {
  const { project, selection, select, edit } = useDesign();
  const faceId =
    selection.kind === "cardFace"
      ? selection.id
      : selection.kind === "region"
        ? selection.faceId
        : (project.cardLayouts ?? [])[0]?.id;
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);

  function addFirst(): void {
    let id: EntityId | null = null;
    const message = edit((current) => {
      const next = addCardFace(current, defaultCardFaceName(current));
      id = next.cardLayouts?.at(-1)?.id ?? null;
      return next;
    });
    if (message === null && id !== null) select({ kind: "cardFace", id });
  }

  if (faceId === undefined || face === undefined) {
    return (
      <div className={`design-canvas ${styles.empty}`} aria-label="Card faces surface">
        <div className={styles.emptyContent}>
          <Text>
            This project has no card faces. Cards get an automatic look until you design one.
          </Text>
          <Button leftSection={<CardFaceIcon size={18} />} onClick={addFirst}>
            Add a card face
          </Button>
        </div>
      </div>
    );
  }
  return <CardFaceStageContent key={faceId} faceId={faceId} face={face} />;
}

function CardFaceStageContent({
  faceId,
  face,
}: {
  faceId: EntityId;
  face: CardFaceLayoutDefinition;
}) {
  const {
    project,
    selection,
    select,
    edit,
    endEdit,
    scheme,
    cardSide,
    onCardSideChange,
    hoveredRegion,
  } = useDesign();
  const [cardIndex, setCardIndex] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { containerRef, size } = useStageSize(INSETS);
  const fonts = useFontsReady();
  const allUsers = faceUsers(project, faceId);
  const frontUsers = faceUsers(project, faceId, "front");
  const backUsers = faceUsers(project, faceId, "back");
  const users = faceUsers(project, faceId, cardSide);
  const definition: ComponentDefinition =
    users[cardIndex] ?? exampleCardDefinition(project, face, cardSide);

  useEffect(() => setCardIndex(0), [faceId, cardSide]);
  useEffect(() => {
    if (frontUsers.length === 0 && backUsers.length > 0) onCardSideChange("back");
    else if (backUsers.length === 0 && frontUsers.length > 0) onCardSideChange("front");
  }, [faceId, frontUsers.length, backUsers.length, onCardSideChange]);
  useEffect(() => {
    setCardIndex((current) => Math.min(current, Math.max(0, users.length - 1)));
  }, [users.length]);

  const card = definition.size;
  const constraintCard = faceCardSize(project, faceId, definition);
  const geometry = cardGeometry(size, card);
  const cardFace =
    definition.appearance?.kind === "card" ? definition.appearance[cardSide] : undefined;
  const faceIsDrawn = cardFace?.layoutId === faceId;
  const automatic = cardSide === "front" && faceIsDrawn && face.regions.length === 0;
  const gestures = useCardRegionGestures({
    faceId,
    card: constraintCard,
    scale: geometry.scale,
    cardBox: geometry.box,
    enabled: faceIsDrawn,
  });
  const displayProject = gestures.displayProject;
  const displayFace = (displayProject.cardLayouts ?? []).find(
    (candidate) => candidate.id === faceId,
  );
  const palette = useMemo(() => tablePalette(scheme), [scheme]);

  const render = useCallback(
    (context: CanvasRenderingContext2D): void => {
      context.clearRect(0, 0, size.width, size.height);
      if (cardFace === undefined) return;
      context.save();
      drawCard(context, {
        definition,
        attributes: cardFace.fields,
        project: displayProject,
        side: cardSide,
        box: geometry.box,
        palette,
      });
      context.restore();
    },
    [cardFace, cardSide, definition, displayProject, geometry.box, palette, size],
  );
  useStageDrawing({
    canvasRef,
    size,
    render,
    revision: fonts.revision,
    immediate: true,
  });

  const selectedRegion =
    faceIsDrawn && selection.kind === "region" && selection.faceId === faceId
      ? displayFace?.regions.find((candidate) => candidate.id === selection.id)
      : undefined;
  const hovered =
    hoveredRegion?.faceId === faceId
      ? displayFace?.regions.find((candidate) => candidate.id === hoveredRegion.id)
      : undefined;
  const draftGuides = gestures.draft?.guides;
  const guides: ScreenGuides | undefined =
    draftGuides === undefined ? undefined : screenGuides(draftGuides, geometry.box, geometry.scale);
  const showGuides =
    guides !== undefined && (guides.vertical.length > 0 || guides.horizontal.length > 0);

  function startAutomatic(): void {
    edit((current) => startAutomaticRegions(current, faceId, cardSide));
  }

  function add(kind: (typeof REGION_BUTTONS)[number]["kind"]): void {
    let nextSelection: Selection | null = null;
    const message = edit((current) => {
      const withRegion = addRegion(current, faceId, kind);
      const nextFace = (withRegion.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
      const added = nextFace?.regions.at(-1);
      if (added === undefined) return withRegion;
      nextSelection = { kind: "region", faceId, id: added.id };
      return replaceCardRegion(withRegion, faceId, fitRegion(added, constraintCard));
    });
    if (message === null && nextSelection !== null) select(nextSelection);
  }

  function stepCard(direction: number): void {
    setCardIndex((current) => Math.max(0, Math.min(users.length - 1, current + direction)));
  }

  return (
    <div className={`design-canvas ${styles.stage}`} role="region" aria-label="Card faces surface">
      <div className={styles.toolbar}>
        <ActionIcon
          aria-label="Previous card"
          variant="subtle"
          disabled={users.length < 2}
          onClick={() => stepCard(-1)}
        >
          <IconChevronLeft size={18} />
        </ActionIcon>
        <Text className={styles.faceName} size="sm" fw={600}>
          {users.length === 0 ? "Example card" : pieceDisplayName(project, definition.id)}
        </Text>
        <ActionIcon
          aria-label="Next card"
          variant="subtle"
          disabled={users.length < 2}
          onClick={() => stepCard(1)}
        >
          <IconChevronRight size={18} />
        </ActionIcon>
      </div>
      <div ref={containerRef} className={styles.canvasArea}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          role="img"
          aria-label={`${face.name} card face`}
          tabIndex={0}
          style={{
            cursor: gestures.dragging ? "grabbing" : "default",
            opacity: automatic ? 0.45 : 1,
          }}
          onBlur={endEdit}
          onKeyDown={gestures.keyDown}
          onPointerDown={gestures.pointerDown}
          onPointerMove={gestures.pointerMove}
          onPointerUp={gestures.pointerUp}
          onPointerCancel={gestures.pointerCancel}
          onLostPointerCapture={gestures.pointerLostCapture}
        />
        {automatic ? (
          <div
            className={styles.automaticMessage}
            style={{
              left: geometry.box.x,
              top: geometry.box.y + geometry.box.height,
              width: geometry.box.width,
            }}
          >
            <div className={styles.automaticPanel}>
              <Text size="sm">Automatic: add a region to design your own</Text>
              <Button size="xs" onClick={startAutomatic}>
                Start from this
              </Button>
            </div>
          </div>
        ) : null}
        {selectedRegion === undefined || displayFace === undefined ? null : (
          <Overlay
            name={`${REGION_LABELS[selectedRegion.kind]} region`}
            size={size}
            box={screenRegionBox(selectedRegion, geometry.box, geometry.scale)}
            bodyInteractive={false}
            showPoints={false}
            outline
            {...(gestures.draft?.badge === undefined ? {} : { badge: gestures.draft.badge })}
            onResize={(handle, delta, phase, shift) =>
              gestures.overlayResize(selectedRegion.id, handle, delta, phase, shift)
            }
          />
        )}
        {hovered === undefined || hovered.id === selectedRegion?.id ? null : (
          <Overlay
            name={`${REGION_LABELS[hovered.kind]} region`}
            size={size}
            box={screenRegionBox(hovered, geometry.box, geometry.scale)}
            bodyInteractive={false}
            showHandles={false}
            showPoints={false}
            outline
          />
        )}
        {showGuides && guides !== undefined ? (
          <Overlay
            name="Card face"
            size={size}
            guides={guides}
            bodyInteractive={false}
            showHandles={false}
            showPoints={false}
          />
        ) : null}
      </div>
      <div className={styles.footer}>
        <Text size="xs" c="dimmed">
          Used by {allUsers.length} {allUsers.length === 1 ? "card" : "cards"}
        </Text>
        <Group gap="xs" wrap="wrap" role="group" aria-label="Add a region">
          <Text size="xs" c="dimmed">
            Add
          </Text>
          {REGION_BUTTONS.map((item) => (
            <Button
              key={item.kind}
              size="xs"
              variant="default"
              leftSection={<item.icon size={16} />}
              disabled={!faceIsDrawn}
              onClick={() => add(item.kind)}
            >
              {item.label}
            </Button>
          ))}
        </Group>
      </div>
    </div>
  );
}
