import { colorsTuple, createTheme, defaultVariantColorsResolver } from "@mantine/core";
import type { ConvertCSSVariablesInput, VariantColorsResolver } from "@mantine/core";
import { tokens } from "./tokens.js";
import type { Scheme } from "./tokens.js";

const type = tokens.type;
const heading = (style: { size: string; lineHeight: string; weight: string }) => ({
  fontSize: style.size,
  lineHeight: style.lineHeight,
  fontWeight: style.weight,
});

const variantColorResolver: VariantColorsResolver = (input) => {
  const colors = defaultVariantColorsResolver(input);
  if (input.variant === "filled" && (input.color === "primary" || input.color === "danger")) {
    return { ...colors, color: "var(--on-accent)" };
  }
  return colors;
};

export const theme = createTheme({
  respectReducedMotion: true,
  fontFamily: type.fontFamily,
  fontSizes: {
    xs: type.caption.size,
    sm: type.body.size,
    md: type.title.size,
    lg: type.headline.size,
    xl: type.headline.size,
  },
  lineHeights: {
    xs: type.caption.lineHeight,
    sm: type.body.lineHeight,
    md: type.title.lineHeight,
    lg: type.headline.lineHeight,
    xl: type.headline.lineHeight,
  },
  fontWeights: {
    regular: type.body.weight,
    medium: type.caption.weight,
    semibold: type.strong.weight,
    bold: type.headline.weight,
  },
  headings: {
    fontFamily: type.fontFamily,
    fontWeight: type.headline.weight,
    textWrap: "wrap",
    sizes: {
      h1: heading(type.headline),
      h2: heading(type.title),
      h3: heading(type.strong),
      h4: heading(type.body),
      h5: heading(type.caption),
      h6: heading(type.caption),
    },
  },
  radius: {
    xs: tokens.radii.control,
    sm: tokens.radii.control,
    md: tokens.radii.panel,
    lg: tokens.radii.panel,
    xl: tokens.radii.pill,
  },
  defaultRadius: "sm",
  spacing: {
    xs: tokens.spacing.s1,
    sm: tokens.spacing.s2,
    md: tokens.spacing.s3,
    lg: tokens.spacing.s4,
    xl: tokens.spacing.s5,
    xxl: tokens.spacing.s6,
  },
  primaryColor: "primary",
  primaryShade: { light: 6, dark: 6 },
  colors: {
    primary: colorsTuple(tokens.primaryScale.light),
    danger: colorsTuple(tokens.dangerScale.light),
  },
  autoContrast: true,
  white: tokens.schemes.light.onAccent,
  black: tokens.schemes.dark.onAccent,
  variantColorResolver,
  components: {
    Button: {
      defaultProps: { size: "sm" },
      styles: {
        label: {
          lineHeight: type.body.lineHeight,
          textBoxTrim: "none",
        },
      },
    },
    ActionIcon: { defaultProps: { variant: "subtle" } },
    Modal: { defaultProps: { closeButtonProps: { "aria-label": "Close" } } },
    Drawer: { defaultProps: { closeButtonProps: { "aria-label": "Close" } } },
    Tooltip: { defaultProps: { openDelay: 400, withArrow: true } },
  },
});

function colorVariables(scheme: Scheme): Record<string, string> {
  const colors = tokens.schemes[scheme];
  const variables: Record<string, string> = {
    "--bg": colors.bg,
    "--surface": colors.surface,
    "--surface-2": colors.surface2,
    "--border": colors.border,
    "--line": `1px solid ${colors.border}`,
    "--text": colors.text,
    "--text-2": colors.text2,
    "--accent": colors.accent,
    "--on-accent": colors.onAccent,
    "--legal": colors.legal,
    "--danger": colors.danger,
    "--table": colors.table,
    "--zone": colors.zone,
    "--zone-line": colors.zoneLine,
    "--mantine-color-body": "var(--bg)",
    "--mantine-color-text": "var(--text)",
    "--mantine-color-bright": "var(--text)",
    "--mantine-color-dimmed": "var(--text-2)",
    "--mantine-color-placeholder": "var(--text-2)",
    "--mantine-color-default": "var(--surface)",
    "--mantine-color-default-hover": "var(--surface-2)",
    "--mantine-color-default-color": "var(--text)",
    "--mantine-color-default-border": "var(--border)",
    "--mantine-color-border": "var(--border)",
    "--mantine-color-surface": "var(--surface)",
    "--mantine-color-surface-2": "var(--surface-2)",
    "--mantine-color-error": "var(--danger)",
    "--mantine-color-success": "var(--legal)",
    "--mantine-color-anchor": "var(--accent)",
    "--mantine-primary-color-contrast": "var(--on-accent)",
    "--mantine-color-disabled": "var(--surface-2)",
    "--mantine-color-disabled-color": "var(--text-2)",
    "--mantine-color-disabled-border": "var(--border)",
  };
  for (const [name, shadow] of Object.entries(tokens.elevation[scheme]))
    variables[`--${name}`] = shadow;
  for (const [name, scale] of [
    ["primary", tokens.primaryScale[scheme]],
    ["danger", tokens.dangerScale[scheme]],
  ] as const) {
    scale.forEach((color, index) => {
      variables[`--mantine-color-${name}-${index}`] = color;
    });
  }
  return variables;
}

export function cssVariablesResolver(): ConvertCSSVariablesInput {
  return {
    variables: {
      "--s1": tokens.spacing.s1,
      "--s2": tokens.spacing.s2,
      "--s3": tokens.spacing.s3,
      "--s4": tokens.spacing.s4,
      "--s5": tokens.spacing.s5,
      "--s6": tokens.spacing.s6,
      "--focus-ring-width": tokens.focus.ring,
      "--focus-ring-offset": tokens.focus.offset,
      "--table-preview-height": `${tokens.tableStage.previewHeight}px`,
      "--template-preview-width": `${tokens.tableStage.templatePreviewWidth}px`,
      "--template-preview-height": `${tokens.tableStage.templatePreviewHeight}px`,
      "--table-zoom-font-size": tokens.tableStage.zoomFontSize,
      "--table-zoom-width": tokens.tableStage.zoomWidth,
      "--table-tooltip-width": tokens.tableStage.tooltipWidth,
      "--play-top-inset": `${tokens.play.topInset}px`,
      "--play-status-height": tokens.play.statusHeight,
      "--play-seat-avatar-size": tokens.play.seatAvatarSize,
      "--play-action-bar-height": tokens.play.actionBarHeight,
      "--play-action-bar-max-width": tokens.play.actionBarMaxWidth,
      "--play-overflow-height": tokens.play.overflowHeight,
      "--play-off-table-height": tokens.play.offTableHeight,
      "--play-right-panel-width": tokens.play.rightPanelWidth,
      "--play-right-panel-narrow-width": tokens.play.rightPanelNarrowWidth,
      "--play-right-panel-rail-width": tokens.play.rightPanelRailWidth,
      "--play-seat-name-width": tokens.play.seatNameWidth,
      "--play-seat-name-narrow-width": tokens.play.seatNameNarrowWidth,
      "--play-off-table-card-width": `${tokens.play.offTableCardWidth}px`,
      "--play-off-table-card-height": `${tokens.play.offTableCardHeight}px`,
      "--shell-top-bar-height": tokens.shell.topBarHeight,
      "--shell-control-height": tokens.shell.controlHeight,
      "--shell-debug-drawer-height": tokens.shell.debugDrawerHeight,
      "--shell-project-name-width": tokens.shell.projectNameWidth,
      "--shell-project-name-narrow-width": tokens.shell.projectNameNarrowWidth,
      "--shell-players-width": tokens.shell.playersWidth,
      "--shell-players-narrow-width": tokens.shell.playersNarrowWidth,
      "--shell-layout-width": tokens.shell.layoutWidth,
      "--shell-layout-narrow-width": tokens.shell.layoutNarrowWidth,
      "--shell-narrow-width": tokens.shell.narrowWidth,
      "--design-tree-width": tokens.design.treeWidth,
      "--design-inspector-width": tokens.design.inspectorWidth,
      "--design-rail-width": tokens.design.railWidth,
      "--design-row-height": tokens.design.rowHeight,
      "--design-sheet-row-height": tokens.design.sheetRowHeight,
      "--design-panel-header-height": tokens.design.panelHeaderHeight,
      "--design-surface-bar-height": tokens.design.surfaceBarHeight,
      "--design-piece-picture-size": `${tokens.design.piecePictureSize}px`,
      "--design-picture-preview-height": tokens.design.picturePreviewHeight,
      "--design-divider-width": `${tokens.design.dividerWidth}px`,
      "--design-canvas-handle-size": tokens.design.canvasHandleSize,
      "--design-canvas-hit-size": tokens.design.canvasHandleHitSize,
      "--design-canvas-guide-width": tokens.design.canvasGuideWidth,
    },
    light: colorVariables("light"),
    dark: colorVariables("dark"),
  };
}
