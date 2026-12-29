import "@fontsource-variable/inter";
import { initializeGame, TOKEN_SHAPES, viewFor } from "@web-bg/engine";
import type {
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentDefinition,
  FacePattern,
  GameState,
  TokenShape,
} from "@web-bg/engine";
import { createDefaultProject, createDefaultSeats } from "../test/fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { drawBoard } from "../src/table/draw/board.js";
import { drawCard, drawHiddenCard } from "../src/table/draw/card.js";
import { automaticBackFace, defaultTokenAppearance } from "../src/table/draw/defaults.js";
import { drawDie } from "../src/table/draw/die.js";
import { drawScene, measureWith } from "../src/table/draw/index.js";
import type { Interaction } from "../src/table/draw/index.js";
import { setFont } from "../src/table/draw/primitives.js";
import { drawToken } from "../src/table/draw/token.js";
import { layoutTable } from "../src/table/layout.js";
import { loadInterfaceFonts } from "../src/table/stage/useFontsReady.js";
import { buildScene } from "../src/table/scene.js";
import { tablePalette } from "../src/theme/palette.js";
import type { TablePalette } from "../src/theme/palette.js";

const RED = "#C2272D";
const INK = "#1B1E27";
const WHITE = "#FFFFFF";
const widths = [150, 90, 40] as const;
const patterns: FacePattern[] = ["plain", "lattice", "stripes", "dots", "rays"];

function region(
  id: string,
  kind: CardRegionDefinition["kind"],
  x: number,
  y: number,
  width: number,
  height: number,
  fieldAttributeId: string | null = null,
  style?: CardRegionDefinition["style"],
): CardRegionDefinition {
  return {
    id,
    kind,
    x,
    y,
    width,
    height,
    fieldAttributeId,
    ...(style === undefined ? {} : { style }),
  };
}

const frontLayout: CardFaceLayoutDefinition = {
  id: "gallery-front",
  name: "Gallery front",
  regions: [
    region("rank-title", "title", 4, 4, 14, 12, null, {
      size: 6,
      weight: "bold",
      colorBy: "suit",
    }),
    region("rank-bottom", "field", 45, 72, 14, 12, "rank", {
      size: 6,
      weight: "bold",
      rotate: 180,
      colorBy: "suit",
    }),
    region("suit", "field", 15, 24, 33, 40, "suit", {
      size: 20,
      align: "center",
      valign: "middle",
      colorBy: "suit",
    }),
  ],
  valueStyles: {
    suit: {
      heart: { symbol: "heart", color: RED },
      diamond: { symbol: "diamond", color: RED },
      club: { symbol: "club", color: INK },
      spade: { symbol: "spade", color: INK },
      crown: { symbol: "crown", color: INK },
      star: { symbol: "star", color: INK },
    },
  },
};

const backLayout: CardFaceLayoutDefinition = {
  id: "gallery-back",
  name: "Gallery back",
  regions: [],
};
const cardLayouts = [frontLayout, backLayout];
const galleryProject = { ...createDefaultProject(), cardLayouts };

function colour(suit: string): string {
  return suit === "heart" || suit === "diamond" ? RED : INK;
}

function card(
  name: string,
  rank: string,
  suit: string,
  pattern: FacePattern = "plain",
): ComponentDefinition {
  return {
    id: name.toLowerCase().replaceAll(" ", "-"),
    type: "card",
    name,
    size: { width: 63.5, height: 88 },
    appearance: {
      kind: "card",
      front: {
        layoutId: frontLayout.id,
        title: rank,
        text: "",
        image: null,
        icons: [],
        fields: { rank, suit },
        style: { background: WHITE, accent: colour(suit), pattern: "plain" },
      },
      back: {
        layoutId: backLayout.id,
        title: "",
        text: "",
        image: null,
        icons: [],
        fields: {},
        style: { background: "#F4F5F8", accent: colour(suit), pattern },
      },
    },
    quantity: null,
    states: [],
    attributes: [
      { id: "rank", name: "Rank", type: "string", defaultValue: rank },
      { id: "suit", name: "Suit", type: "string", defaultValue: suit },
    ],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

const fanCards = [
  card("Ace of Hearts", "A", "heart"),
  card("King of Diamonds", "K", "diamond"),
  card("Queen of Clubs", "Q", "club"),
  card("Jack of Spades", "J", "spade"),
];
const king = card("King", "K", "crown");
const joker = card("Joker", "J", "star");
const backCards = patterns.map((pattern) => card(`Back ${pattern}`, "", "spade", pattern));

function paintCard(
  context: CanvasRenderingContext2D,
  definition: ComponentDefinition,
  box: { x: number; y: number; width: number; height: number },
  palette: TablePalette,
  side: "front" | "back" = "front",
): void {
  drawCard(context, {
    definition,
    attributes: {},
    project: galleryProject,
    side,
    box,
    palette,
  });
}

function paintFan(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  palette: TablePalette,
): void {
  const height = (width * 88) / 63.5;
  fanCards.forEach((definition, index) => {
    const offset = index * width * 0.95;
    const centerX = x + offset + width / 2;
    const centerY = y + height / 2;
    context.save();
    context.translate(centerX, centerY);
    context.rotate((index - 1.5) * 0.07);
    context.translate(-centerX, -centerY);
    paintCard(
      context,
      definition,
      { x: x + offset, y: y + Math.abs(index - 1.5) * 2, width, height },
      palette,
    );
    context.restore();
  });
}

function cardHeight(width: number): number {
  return (width * 88) / 63.5;
}

function rowHeight(width: number): number {
  return cardHeight(width) * 2 + 100;
}

function paintGallery(context: CanvasRenderingContext2D, width: number, height: number): void {
  let y = 0;
  for (const scheme of ["light", "dark"] as const) {
    const palette = tablePalette(scheme);
    const sectionHeight = 60 + widths.reduce((sum, size) => sum + rowHeight(size), 0) + 40;
    context.fillStyle = palette.bg;
    context.fillRect(0, y, width, sectionHeight);
    context.fillStyle = palette.text;
    context.font = "700 24px Inter, system-ui, sans-serif";
    context.fillText(`${scheme} theme`, 30, y + 36);
    y += 60;
    for (const size of widths) {
      const heightForCard = cardHeight(size);
      context.fillStyle = palette.text;
      context.font = "600 16px Inter, system-ui, sans-serif";
      context.fillText(`${size}px wide`, 30, y + 18);
      const contentY = y + 30;
      paintFan(context, 30, contentY, size, palette);
      const specialX = 30 + size * 3.85 + 30;
      paintCard(
        context,
        king,
        { x: specialX, y: contentY, width: size, height: heightForCard },
        palette,
      );
      paintCard(
        context,
        joker,
        { x: specialX + size + 16, y: contentY, width: size, height: heightForCard },
        palette,
      );
      const backsY = contentY + heightForCard + 30;
      backCards.forEach((definition, index) => {
        paintCard(
          context,
          definition,
          {
            x: 30 + index * (size + 12),
            y: backsY,
            width: size,
            height: heightForCard,
          },
          palette,
          "back",
        );
      });
      y += rowHeight(size);
    }
    y += 40;
  }
  context.fillStyle = "#111318";
  context.fillRect(0, y, width, Math.max(0, height - y));
}

const canvas = document.querySelector<HTMLCanvasElement>("#pieces");
if (canvas === null) throw new Error("Gallery canvas is missing.");
const width = 1400;
const height =
  60 +
  (["light", "dark"] as const).length *
    (widths.reduce((sum, size) => sum + rowHeight(size), 0) + 100);
const ratio = window.devicePixelRatio || 1;
canvas.style.width = `${width}px`;
canvas.style.height = `${height}px`;
canvas.width = Math.round(width * ratio);
canvas.height = Math.round(height * ratio);
const context = canvas.getContext("2d");
if (context === null) throw new Error("Canvas 2D is unavailable.");
context.scale(ratio, ratio);

function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Missing ${label}`);
  return value;
}

function prepareCanvas(
  selector: string,
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.querySelector<HTMLCanvasElement>(selector);
  if (canvas === null) throw new Error(`Missing canvas ${selector}`);
  const ratio = window.devicePixelRatio || 1;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("Canvas 2D is unavailable.");
  context.scale(ratio, ratio);
  return { canvas, context };
}

function tokenDefinition(shape: TokenShape): ComponentDefinition {
  const base = must(
    createDefaultProject().componentDefinitions.find((definition) => definition.type === "token"),
    "token definition",
  );
  return {
    ...base,
    appearance: {
      kind: "token",
      shape,
      color: shape === "crown" ? "gold" : shape === "ring" ? "blue" : "red",
      customShape:
        shape === "custom"
          ? [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 10, y: 20 },
            ]
          : null,
    },
  };
}

function paintExtras(context: CanvasRenderingContext2D, scheme: "light" | "dark"): void {
  const palette = tablePalette(scheme);
  context.fillStyle = palette.bg;
  context.fillRect(0, 0, 1120, 500);
  context.fillStyle = palette.text;
  context.font = "700 24px Inter, system-ui, sans-serif";
  context.fillText("Tokens and dice", 30, 38);
  TOKEN_SHAPES.forEach((shape, index) => {
    const definition = tokenDefinition(shape);
    const appearance = must(definition.appearance, "token appearance");
    if (appearance.kind !== "token") throw new Error("Expected token appearance");
    const x = 35 + (index % 5) * 215;
    const y = 70 + Math.floor(index / 5) * 135;
    drawToken(context, {
      appearance,
      box: { x, y, width: 80, height: 80 },
      palette,
    });
    context.fillStyle = palette.text2;
    context.font = "500 13px Inter, system-ui, sans-serif";
    context.fillText(shape, x, y + 103);
  });
  const die = must(
    createDefaultProject().componentDefinitions.find((definition) => definition.type === "die"),
    "die definition",
  );
  for (let index = 0; index < 6; index += 1) {
    const x = 35 + index * 125;
    drawDie(context, {
      definition: die,
      state: `face-${index + 1}`,
      box: { x, y: 365, width: 80, height: 80 },
      palette,
    });
    context.fillStyle = palette.text2;
    context.font = "500 13px Inter, system-ui, sans-serif";
    context.fillText(`Die ${index + 1}`, x, 465);
  }
}

function initialized(project: Parameters<typeof initializeGame>[0]): GameState {
  const layout = must(project.layouts[0], "project layout");
  return structuredClone(initializeGame(project, layout.id, createDefaultSeats(2), 42).state);
}

function paintTicTacToe(context: CanvasRenderingContext2D, scheme: "light" | "dark"): void {
  const sample = must(
    samples.find((candidate) => candidate.id === "tic-tac-toe"),
    "tic-tac-toe",
  );
  const project = sample.load();
  project.derivedValues.push({
    id: "winning-line",
    name: "Winning line",
    formula: { kind: "literal", value: [] },
    sourceId: "ttt-rules",
    highlight: true,
    pins: [],
  });
  const state = initialized(project);
  const winners = ["x-1", "x-2", "x-3"];
  winners.forEach((id, column) => {
    const component = must(
      state.components.find((candidate) => candidate.id === id),
      id,
    );
    component.zoneId = "board";
    component.cell = { row: 0, column };
    component.position = column;
  });
  for (const zone of state.zones) {
    zone.componentIds = zone.componentIds.filter((id) => !winners.includes(id));
  }
  const board = must(
    state.zones.find((zone) => zone.definitionId === "board"),
    "board zone",
  );
  board.componentIds.push(...winners);
  const viewer = "s1";
  const view = viewFor(state, viewer);
  const layout = layoutTable(state, { viewer, view, play: true });
  const scene = buildScene({
    state,
    layout,
    view,
    viewer,
    values: {
      "winning-line": [
        [
          { zoneId: "board", cell: { row: 0, column: 0 } },
          { zoneId: "board", cell: { row: 0, column: 1 } },
          { zoneId: "board", cell: { row: 0, column: 2 } },
        ],
      ],
    },
    size: { width: 1120, height: 500 },
    insets: { top: 20, right: 20, bottom: 20, left: 20 },
    camera: null,
    measure: measureWith(context),
  });
  const interaction: Interaction = {
    selected: null,
    hovered: null,
    focused: null,
    legalPieces: new Set(),
    legalTargets: [],
  };
  drawScene(context, scene, state, interaction, tablePalette(scheme));
}

function defaultProjectWithoutPresentation() {
  const project = createDefaultProject();
  project.name = "Defaults gallery";
  project.cardLayouts = [];
  for (const definition of project.componentDefinitions) {
    if (definition.type === "card" || definition.type === "token" || definition.type === "board") {
      delete definition.appearance;
    }
  }
  const card = project.componentDefinitions.find((definition) => definition.type === "card")!;
  card.name = "Number card";
  card.attributes = [
    { id: "rank", name: "Rank", type: "number", defaultValue: 7 },
    { id: "suit", name: "Suit", type: "string", defaultValue: "hearts" },
    { id: "note", name: "Note", type: "string", defaultValue: "Field notes" },
  ];
  const layout = project.layouts[0]!;
  const original = layout.components.find((component) => component.id === "card")!;
  layout.components.push(
    { ...original, id: "gallery-back-bottom", zoneId: "stack", position: 0 },
    { ...original, id: "gallery-back-top", zoneId: "stack", position: 1 },
  );
  layout.zones.find((zone) => zone.id === "stack")!.componentIds = [
    "gallery-back-bottom",
    "gallery-back-top",
  ];
  const stack = project.zoneDefinitions.find((zone) => zone.id === "stack")!;
  stack.visibility = "hidden-from-all";
  stack.name = "Draw pile";
  return project;
}

function paintDefaults(selector: string, scheme: "light" | "dark"): void {
  const { context } = prepareCanvas(selector, 1120, 500);
  const project = defaultProjectWithoutPresentation();
  const palette = tablePalette(scheme);
  const card = project.componentDefinitions.find((definition) => definition.type === "card")!;
  const token = project.componentDefinitions.find((definition) => definition.type === "token")!;
  context.fillStyle = palette.bg;
  context.fillRect(0, 0, 1120, 500);
  setFont(context, 24, "bold");
  context.fillStyle = palette.text;
  context.textAlign = "left";
  context.textBaseline = "top";
  context.fillText(`${scheme} theme — automatic pieces`, 30, 24);
  const cardBox = { x: 40, y: 82, width: 150, height: 208 };
  drawCard(context, {
    definition: card,
    attributes: { rank: 7, suit: "hearts", note: "Field notes" },
    project,
    side: "front",
    box: cardBox,
    palette,
  });
  drawCard(context, {
    definition: card,
    attributes: { rank: 12, suit: "clubs", note: "Another card" },
    project,
    side: "front",
    box: { ...cardBox, x: 210 },
    palette,
  });
  drawHiddenCard(context, automaticBackFace(project), { ...cardBox, x: 380 }, palette, project);
  const tokenAppearance = defaultTokenAppearance(
    token,
    project,
    palette.seats.map((seat) => seat.fill),
  )!;
  drawToken(context, {
    appearance: tokenAppearance,
    box: { x: 585, y: 120, width: 110, height: 110 },
    palette,
  });
  drawBoard(context, {
    appearance: { kind: "board", image: "" },
    box: { x: 760, y: 82, width: 320, height: 208 },
    palette,
  });
  const labels = [
    ["Automatic card", 40],
    ["Automatic card", 210],
    ["Lattice back", 380],
    ["Default token", 585],
    ["Plain board", 760],
  ] as const;
  setFont(context, 16, "medium");
  context.fillStyle = palette.text2;
  for (const [label, x] of labels) context.fillText(label, x, 320);
}

function paintRegicide(selector: string, scheme: "light" | "dark"): void {
  const { context } = prepareCanvas(selector, 1120, 780);
  const sample = must(
    samples.find((candidate) => candidate.id === "regicide"),
    "Regicide",
  );
  const state = initialized(sample.load());
  const viewer = "s1";
  const view = viewFor(state, viewer);
  const layout = layoutTable(state, { viewer, view, play: true });
  const scene = buildScene({
    state,
    layout,
    view,
    viewer,
    values: view.derivedValues ?? {},
    size: { width: 1120, height: 780 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    camera: null,
    measure: measureWith(context),
  });
  const pieces = scene.items.flatMap((item) =>
    item.kind === "piece" && item.piece.componentId !== null ? [item] : [],
  );
  const cards = pieces.filter((item) => {
    const component = state.components.find((candidate) => candidate.id === item.piece.componentId);
    const definition = state.project.componentDefinitions.find(
      (candidate) => candidate.id === component?.definitionId,
    );
    return definition?.type === "card";
  });
  const selected = cards.find((item) => item.tray) ?? cards[0];
  const selectedId = selected?.piece.componentId ?? null;
  const legalPieces = new Set<string>();
  for (const item of cards.slice(0, 4)) {
    if (item.piece.componentId !== null) legalPieces.add(item.piece.componentId);
  }
  if (selectedId !== null) legalPieces.add(selectedId);
  const firstZone = scene.items.find((item) => item.kind === "zone" && !item.tray);
  const interaction: Interaction = {
    selected: selectedId,
    hovered: null,
    focused: null,
    legalPieces,
    legalTargets: firstZone?.kind === "zone" ? [{ zoneId: firstZone.zoneId, cell: null }] : [],
  };
  drawScene(context, scene, state, interaction, tablePalette(scheme));
}

async function paintAll(): Promise<void> {
  await loadInterfaceFonts();
  paintGallery(context!, width, height);
  const extras = prepareCanvas("#extras", 1120, 500);
  paintExtras(extras.context, "light");
  const darkExtras = prepareCanvas("#extras-dark", 1120, 500);
  paintExtras(darkExtras.context, "dark");
  const ticTacToe = prepareCanvas("#tic-tac-toe", 1120, 500);
  paintTicTacToe(ticTacToe.context, "light");
  const darkTicTacToe = prepareCanvas("#tic-tac-toe-dark", 1120, 500);
  paintTicTacToe(darkTicTacToe.context, "dark");
  paintRegicide("#regicide-light", "light");
  paintRegicide("#regicide-dark", "dark");
  paintDefaults("#defaults-light", "light");
  paintDefaults("#defaults-dark", "dark");
}

void paintAll();
