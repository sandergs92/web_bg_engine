import {
  ActionIcon,
  Badge,
  Button,
  Menu,
  SegmentedControl,
  Select,
  Tooltip,
  useMantineColorScheme,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBug,
  IconCheck,
  IconChevronDown,
  IconDeviceDesktop,
  IconEdit,
  IconMoon,
  IconPlayerPlay,
  IconPlus,
  IconSun,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import type { WorkspaceMode } from "../workspaceState.js";
import { ProjectMenu } from "./ProjectMenu.js";
import type { ProjectMenuProps } from "./ProjectMenu.js";
import styles from "./TopBar.module.css";

export interface TopBarProps extends Omit<ProjectMenuProps, "projectName" | "sampleId"> {
  projectName: string;
  sampleId: string | null;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  seatOptions: number[];
  seatCount: number;
  onSeatCount: (count: number) => void;
  onNewGame: () => void;
  gameEnded?: boolean;
  onRestartDeal: () => void;
  onStartDeal: () => void;
  seeEverything: boolean;
  onSeeEverythingOff: () => void;
  onDebug: () => void;
  layouts?: readonly { id: string; name: string }[];
  layoutId?: string;
  onLayoutChange?: (id: string) => void;
}

function ModeLabel({ mode }: { mode: WorkspaceMode }) {
  return mode === "design" ? (
    <span className={styles.modeLabel}>
      <IconEdit size={16} />
      Design
    </span>
  ) : (
    <span className={styles.modeLabel}>
      <IconPlayerPlay size={16} />
      Play
    </span>
  );
}

export function TopBar({
  projectName,
  sampleId,
  mode,
  onModeChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  seatOptions,
  seatCount,
  onSeatCount,
  onNewGame,
  gameEnded = false,
  onRestartDeal,
  onStartDeal,
  seeEverything,
  onSeeEverythingOff,
  onDebug,
  layouts = [],
  layoutId = "",
  onLayoutChange,
  onNewProject,
  onSample,
  onImport,
  onExport,
  onRename,
  saveStatus = "saved",
}: TopBarProps) {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  return (
    <header className={styles.topBar} aria-label="Editor top bar">
      <div className={styles.left}>
        <span className={styles.appMark} aria-hidden="true">
          <IconEdit size={18} />
        </span>
        <ProjectMenu
          projectName={projectName}
          sampleId={sampleId}
          onNewProject={onNewProject}
          onSample={onSample}
          onImport={onImport}
          onExport={onExport}
          onRename={onRename}
          saveStatus={saveStatus}
        />
        {layouts.length > 1 && (
          <Select
            className={styles.layoutSelect}
            aria-label="Layout"
            size="sm"
            data={layouts.map((layout) => ({ value: layout.id, label: layout.name }))}
            value={layoutId}
            onChange={(value) => {
              if (value !== null) onLayoutChange?.(value);
            }}
            allowDeselect={false}
          />
        )}
        {seeEverything && (
          <Badge
            color="primary"
            variant="light"
            className={styles.seeingBadge}
            rightSection={
              <Tooltip label="Stop seeing everything">
                <ActionIcon
                  size="xs"
                  variant="subtle"
                  aria-label="Stop seeing everything"
                  onClick={onSeeEverythingOff}
                >
                  <IconX size={12} />
                </ActionIcon>
              </Tooltip>
            }
          >
            Seeing everything
          </Badge>
        )}
      </div>
      <SegmentedControl
        className={styles.modeSwitch}
        aria-label="Design or Play"
        value={mode}
        onChange={(next) => onModeChange(next as WorkspaceMode)}
        data={[
          { value: "design", label: <ModeLabel mode="design" /> },
          { value: "play", label: <ModeLabel mode="play" /> },
        ]}
      />
      <div className={styles.right}>
        <Tooltip label="Undo (mod+Z)">
          <ActionIcon aria-label="Undo" disabled={!canUndo} onClick={onUndo}>
            <IconArrowBackUp size={18} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Redo (mod+shift+Z)">
          <ActionIcon aria-label="Redo" disabled={!canRedo} onClick={onRedo}>
            <IconArrowForwardUp size={18} />
          </ActionIcon>
        </Tooltip>
        {mode === "play" && seatOptions.length > 1 && (
          <div className={styles.playersControl}>
            <span className={styles.playersLabel}>
              <IconUsers size={16} />
              <span>Players</span>
            </span>
            <Select
              className={styles.playersSelect}
              aria-label="Players"
              size="sm"
              data={seatOptions.map(String)}
              value={String(seatCount)}
              onChange={(value) => {
                if (value !== null) onSeatCount(Number(value));
              }}
              allowDeselect={false}
            />
          </div>
        )}
        {mode === "play" && (
          <div className={styles.newGame}>
            <Button
              className={styles.newGameMain}
              leftSection={<IconPlus size={16} />}
              variant={gameEnded ? "filled" : "default"}
              onClick={onNewGame}
            >
              New game
            </Button>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <Tooltip label="New game options">
                  <ActionIcon className={styles.newGameMenu} aria-label="New game options">
                    <IconChevronDown size={16} />
                  </ActionIcon>
                </Tooltip>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item onClick={onRestartDeal}>Restart this deal</Menu.Item>
                <Menu.Item onClick={onStartDeal}>Start from a deal number…</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </div>
        )}
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <Tooltip label="Theme">
              <ActionIcon
                className={styles.themeSwitch}
                aria-label={`Theme: ${colorScheme === "auto" ? "System" : colorScheme === "dark" ? "Dark" : "Light"}`}
                variant="subtle"
              >
                {colorScheme === "dark" ? (
                  <IconMoon size={16} />
                ) : colorScheme === "auto" ? (
                  <IconDeviceDesktop size={16} />
                ) : (
                  <IconSun size={16} />
                )}
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown>
            {(
              [
                ["light", "Light", <IconSun key="icon" size={16} />],
                ["dark", "Dark", <IconMoon key="icon" size={16} />],
                ["auto", "System", <IconDeviceDesktop key="icon" size={16} />],
              ] as const
            ).map(([value, label, icon]) => (
              <Menu.Item
                key={value}
                leftSection={icon}
                rightSection={colorScheme === value ? <IconCheck size={16} /> : undefined}
                onClick={() => setColorScheme(value)}
              >
                {label}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
        <Tooltip label="Debug">
          <ActionIcon aria-label="Debug" onClick={onDebug}>
            <IconBug size={18} />
          </ActionIcon>
        </Tooltip>
      </div>
    </header>
  );
}

export default TopBar;
