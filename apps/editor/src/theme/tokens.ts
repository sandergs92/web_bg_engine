export type Scheme = "light" | "dark";

const white = "#FFFFFF";
const darkText = "#11131A";
const lightAccent = "#4453C9";
const darkAccent = "#8E9BFF";
const lightDanger = "#B3261E";
const darkDanger = "#FF8A80";

function channels(hex: string): number[] {
  return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function mix(hex: string, target: string, amount: number): string {
  const from = channels(hex);
  const to = channels(target);
  const result = from.map((channel, index) => {
    const destination = to[index] ?? channel;
    return Math.round(channel + (destination - channel) * amount)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${result.join("").toUpperCase()}`;
}

function colourScale(accent: string): string[] {
  return Array.from({ length: 10 }, (_, index) => {
    if (index === 6) return accent;
    const target = index < 6 ? white : darkText;
    const amount = index < 6 ? (6 - index) * 0.15 : (index - 6) * 0.2;
    return mix(accent, target, amount);
  });
}

const lightSeatFills = [lightAccent, "#B4540A", "#0B7285", "#A61E6B", "#2B7A2B", "#6F3CC3"];

export const tokens = {
  spacing: { s1: "4px", s2: "8px", s3: "12px", s4: "16px", s5: "24px", s6: "32px" },
  radii: { control: "6px", panel: "10px", pill: "999px" },
  type: {
    fontFamily:
      '"Inter Variable", Inter, system-ui, -apple-system, ' +
      'BlinkMacSystemFont, "Segoe UI", sans-serif',
    caption: { size: "12px", lineHeight: "16px", weight: "500" },
    body: { size: "14px", lineHeight: "20px", weight: "400" },
    strong: { size: "14px", lineHeight: "20px", weight: "600" },
    title: { size: "16px", lineHeight: "24px", weight: "600" },
    headline: { size: "22px", lineHeight: "28px", weight: "700" },
  },
  focus: { ring: "2px", offset: "2px" },
  tableStage: {
    previewHeight: 240,
    templatePreviewWidth: 240,
    templatePreviewHeight: 140,
    zoomFontSize: "13px",
    zoomWidth: "60px",
    tooltipWidth: "260px",
    choiceLabelFontSize: 11,
    choiceLabelHeight: 18,
    choiceLabelPadding: 12,
    choiceLabelGap: 4,
    choiceLabelRadius: 4,
    diePipRadiusRatio: 0.08,
    dieTextRatio: 0.55,
    dieTextPadding: 4,
    cellCountWidth: 18,
    cellCountHeight: 14,
  },
  play: {
    topInset: 75,
    statusHeight: "40px",
    seatAvatarSize: "24px",
    actionBarHeight: "56px",
    actionBarMaxWidth: "960px",
    overflowHeight: "48px",
    offTableHeight: "104px",
    rightPanelWidth: "320px",
    rightPanelNarrowWidth: "280px",
    rightPanelRailWidth: "40px",
    seatNameWidth: "120px",
    seatNameNarrowWidth: "80px",
    sheetChangeFadeMs: 900,
    sheetChangeAlpha: 0.18,
    sheetLegalAlpha: 0.14,
    sheetPreviewAlpha: 0.65,
    trayMaxWidth: 960,
    offTableCardWidth: 64,
    offTableCardHeight: 88,
  },
  design: {
    treeWidth: "264px",
    inspectorWidth: "320px",
    railWidth: "40px",
    rowHeight: "28px",
    sheetRowHeight: "32px",
    panelHeaderHeight: "40px",
    surfaceBarHeight: "40px",
    piecePictureSize: 48,
    picturePreviewHeight: "96px",
    piecePicturePadding: 2,
    dividerWidth: 1,
    canvasHandleSize: "10px",
    canvasHandleHitSize: "20px",
    canvasGuideWidth: "1px",
  },
  shell: {
    topBarHeight: "52px",
    controlHeight: "32px",
    debugDrawerHeight: "280px",
    projectNameWidth: "220px",
    projectNameNarrowWidth: "160px",
    playersWidth: "144px",
    playersNarrowWidth: "64px",
    layoutWidth: "160px",
    layoutNarrowWidth: "120px",
    narrowWidth: "75rem",
  },
  elevation: {
    light: {
      e0: "none",
      e1: "0 0 0 1px #D9DCE4",
      e2: "0 2px 8px #1B1E2724",
      e3: "0 8px 28px #1B1E2738",
    },
    dark: {
      e0: "none",
      e1: "0 0 0 1px #343945",
      e2: "0 2px 8px #00000080",
      e3: "0 8px 28px #000000A6",
    },
  },
  schemes: {
    light: {
      bg: "#F4F5F8",
      surface: white,
      surface2: "#F0F1F5",
      border: "#D9DCE4",
      text: "#1B1E27",
      text2: "#5A6072",
      accent: lightAccent,
      onAccent: white,
      legal: "#0A6F4D",
      danger: lightDanger,
      table: "#DDE3EA",
      zone: "#EDF1F5",
      zoneLine: "#AEB8C5",
    },
    dark: {
      bg: "#111318",
      surface: "#1A1D24",
      surface2: "#232731",
      border: "#343945",
      text: "#ECEEF3",
      text2: "#A4ABBC",
      accent: darkAccent,
      onAccent: darkText,
      legal: "#3DD6A0",
      danger: darkDanger,
      table: "#1F252D",
      zone: "#29303A",
      zoneLine: "#465160",
    },
  },
  seats: {
    light: lightSeatFills.map((fill) => ({ fill, text: white })),
    dark: lightSeatFills.map((fill) => ({ fill: mix(fill, white, 0.3), text: darkText })),
  },
  card: {
    backs: [
      { background: "#EEF0FF", accent: "#4453C9" },
      { background: "#E6F4F3", accent: "#0B7285" },
      { background: "#FFF1E8", accent: "#B4540A" },
      { background: "#F9EAF2", accent: "#A61E6B" },
      { background: "#EDF5EA", accent: "#2B7A2B" },
      { background: "#F0EBFA", accent: "#6F3CC3" },
    ],
    symbolRed: "#C2272D",
  },
  primaryScale: { light: colourScale(lightAccent), dark: colourScale(darkAccent) },
  dangerScale: { light: colourScale(lightDanger), dark: colourScale(darkDanger) },
} as const;
