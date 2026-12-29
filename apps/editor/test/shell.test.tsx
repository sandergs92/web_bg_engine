import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { createPlaySession } from "../src/playSession.js";
import { DebugDrawer } from "../src/shell/DebugDrawer.js";
import type { DebugMoveControls } from "../src/shell/DebugDrawer.js";
import { TopBar } from "../src/shell/TopBar.js";
import type { TopBarProps } from "../src/shell/TopBar.js";
import { ThemeProvider } from "../src/theme/ThemeProvider.js";

const noop = () => undefined;

const topBarProps: TopBarProps = {
  projectName: "Untitled project",
  sampleId: "default",
  mode: "design",
  onModeChange: noop,
  canUndo: false,
  canRedo: false,
  onUndo: noop,
  onRedo: noop,
  seatOptions: [],
  seatCount: 2,
  onSeatCount: noop,
  onNewGame: noop,
  onRestartDeal: noop,
  onStartDeal: noop,
  seeEverything: false,
  onSeeEverythingOff: noop,
  onDebug: noop,
  onNewProject: noop,
  onSample: noop,
  onImport: noop,
  onExport: noop,
  onRename: noop,
};

function drawerProps(overrides: Partial<Parameters<typeof DebugDrawer>[0]> = {}) {
  return {
    opened: true,
    onClose: noop,
    seeEverything: false,
    onSeeEverythingChange: noop,
    showTimingWindows: false,
    onShowTimingWindowsChange: noop,
    showHelperValues: false,
    onShowHelperValuesChange: noop,
    showInternalNames: false,
    onShowInternalNamesChange: noop,
    seed: 42,
    controls: null,
    ...overrides,
  };
}

function render(children: ReactNode): string {
  return renderToStaticMarkup(<ThemeProvider>{children}</ThemeProvider>);
}

describe("shell", () => {
  it("server-renders labels, switches, and disabled history controls without raw form widgets", () => {
    const html = render(
      <>
        <TopBar {...topBarProps} />
        <DebugDrawer
          {...drawerProps({
            showTimingWindows: true,
            showHelperValues: true,
            showInternalNames: true,
          })}
        />
      </>,
    );
    for (const text of [
      "Project: Untitled project",
      "Design",
      "Play",
      "Undo",
      "Redo",
      "Debug",
      "See everything",
      "Timing windows",
      "Helper values",
      "Internal names",
      "Complete log",
      "Move as JSON",
    ])
      expect(html).toContain(text);
    expect(html).toContain('aria-label="Undo"');
    expect(html).toContain('aria-label="Redo"');
    expect(html).toContain("checked");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("<details");
  });

  it("shows the deal number and Seeing everything badge only when requested", () => {
    const hidden = render(
      <>
        <TopBar {...topBarProps} />
        <DebugDrawer {...drawerProps()} />
      </>,
    );
    expect(hidden).not.toContain("Deal number: 42");
    expect(hidden).not.toContain("Seeing everything");

    const visible = render(
      <>
        <TopBar {...topBarProps} seeEverything />
        <DebugDrawer {...drawerProps({ seeEverything: true })} />
      </>,
    );
    expect(visible).toContain("Deal number: 42");
    expect(visible).toContain("Seeing everything");
  });

  it("puts move validation beside the JSON control and disables Play this move", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const session = createPlaySession(project, "layout-default", seats, 42);
    const controls: DebugMoveControls = {
      moveText: "{",
      validationError: "Malformed move JSON",
      onMoveTextChange: noop,
      onApplyMove: noop,
      events: [],
      state: session.state,
      visible: null,
      showInternalNames: false,
    };
    const html = render(<DebugDrawer {...drawerProps({ controls })} />);
    expect(html).toContain("Malformed move JSON");
    expect(html).toContain("Play this move");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>.*Play this move/s);
  });
});
