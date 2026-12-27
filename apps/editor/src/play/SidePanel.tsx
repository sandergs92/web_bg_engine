import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  ActionIcon,
  Button,
  ScrollArea,
  Table as MantineTable,
  Tabs,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import {
  IconArrowDown,
  IconBook,
  IconList,
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconTable,
} from "@tabler/icons-react";
import type { GameEvent, GameState, PlayerView } from "@web-bg/engine";
import { formatValue } from "../eventSentences.js";
import { Markdown } from "./markdown.js";
import { seatAvatar } from "./seatStyle.js";
import { tellStory } from "./story.js";
import type { StoryLine, StoryTurn } from "./story.js";
import styles from "./SidePanel.module.css";

export interface SidePanelProps {
  state: GameState;
  events: readonly GameEvent[];
  /** The redacted view used for the story, or null when See everything is on. */
  view: PlayerView | null;
  /** Values always come from the viewed seat's redacted DTO. */
  tableView?: PlayerView;
}

interface TableValue {
  key: string;
  label: string;
  text: string;
}

interface SeatValueColumn {
  key: string;
  label: string;
  values: (string | null)[];
}

interface TableModel {
  values: TableValue[];
  seatColumns: SeatValueColumn[];
  showScores: boolean;
}

function movementLabel(text: string): string | null {
  const arrow = text.indexOf(" → ");
  const separator = text.indexOf(": ");
  if (arrow < 0 || separator < 0 || separator > arrow) return null;
  const subject = text.slice(0, separator);
  const route = text.slice(separator + 2, arrow);
  const destination = text.slice(arrow + 3);
  if (route.length === 0 && destination.length === 0) return `${subject} moved`;
  if (route.length === 0) return `${subject} moved to ${destination}`;
  if (destination.length === 0) return `${subject} moved from ${route}`;
  return `${subject} moved from ${route} to ${destination}`;
}

function StoryDetails({ line }: { line: StoryLine }) {
  const [opened, setOpened] = useState(false);
  const detailsId = `story-details-${line.id}`;
  const label = movementLabel(line.text);
  if (line.details.length === 0) {
    return (
      <div className={styles.lineButton} aria-label={label ?? undefined}>
        {line.text}
      </div>
    );
  }
  return (
    <div>
      <UnstyledButton
        className={styles.lineButton}
        aria-expanded={opened}
        aria-controls={detailsId}
        aria-label={label ?? `Details for ${line.text}`}
        onClick={() => setOpened((current) => !current)}
      >
        {line.text}
      </UnstyledButton>
      {opened ? (
        <div id={detailsId} className={styles.details}>
          {line.details.map((detail, index) => (
            <Text key={index} size="sm" aria-label={movementLabel(detail) ?? undefined}>
              {detail}
            </Text>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function StoryLineView({
  state,
  line,
  primary,
}: {
  state: GameState;
  line: StoryLine;
  primary: boolean;
}) {
  const seatIndex = state.seats.findIndex((seat) => seat.id === line.seat);
  const showAvatar = primary && seatIndex >= 0;
  return (
    <div
      className={`${styles.storyLine} ${primary ? styles.moveStart : styles.moveDetail} ${showAvatar ? "" : styles.noAvatar}`}
    >
      {showAvatar ? (
        <span className={styles.seatInitial} aria-hidden="true">
          {seatAvatar(state, seatIndex)}
        </span>
      ) : null}
      <StoryDetails line={line} />
    </div>
  );
}

function moveKey(line: StoryLine): string {
  if (!line.id.startsWith("move-")) return line.id;
  return line.id.split("-").slice(0, 2).join("-");
}

function MovesView({ state, lines }: { state: GameState; lines: readonly StoryLine[] }) {
  const groups: { key: string; lines: StoryLine[] }[] = [];
  for (const line of lines) {
    const key = moveKey(line);
    const previous = groups.at(-1);
    if (previous?.key === key) previous.lines.push(line);
    else groups.push({ key, lines: [line] });
  }
  return (
    <div className={styles.moves}>
      {groups.map((group) => (
        <div className={styles.move} key={group.key}>
          {group.lines.map((line, index) => (
            <StoryLineView key={line.id} state={state} line={line} primary={index === 0} />
          ))}
        </div>
      ))}
    </div>
  );
}

function TurnView({ state, turn }: { state: GameState; turn: StoryTurn }) {
  const heading =
    turn.turn === 0
      ? "Setup"
      : `Turn ${turn.turn}${turn.seat === null ? "" : ` · ${state.seats.find((seat) => seat.id === turn.seat)?.displayName ?? "Player"}`}`;
  return (
    <section className={styles.turn} aria-label={heading}>
      <Text size="xs" fw={600} className={styles.turnHeading}>
        {heading}
      </Text>
      <MovesView state={state} lines={turn.lines} />
    </section>
  );
}

function LogTab({ state, events, view }: Omit<SidePanelProps, "tableView">) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [atNewest, setAtNewest] = useState(true);
  const followingRef = useRef(true);
  const lastScrollHeightRef = useRef(0);
  const turns = useMemo(() => tellStory(state, events, view), [state, events, view]);
  useEffect(() => {
    if (!atNewest) return;
    const viewport = viewportRef.current;
    if (viewport !== null) {
      viewport.scrollTop = viewport.scrollHeight;
      lastScrollHeightRef.current = viewport.scrollHeight;
    }
  }, [atNewest, turns]);
  const newest = () => {
    const viewport = viewportRef.current;
    if (viewport === null) return;
    viewport.scrollTo({ top: viewport.scrollHeight, behavior: "smooth" });
    followingRef.current = true;
    setAtNewest(true);
  };
  return (
    <div className={styles.logWrap}>
      <ScrollArea
        className={styles.logScroll}
        type="auto"
        viewportRef={viewportRef}
        onScrollPositionChange={() => {
          const viewport = viewportRef.current;
          if (viewport === null) return;
          const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
          const grew = viewport.scrollHeight > lastScrollHeightRef.current;
          if (grew && followingRef.current) {
            viewport.scrollTop = viewport.scrollHeight;
            followingRef.current = true;
            setAtNewest(true);
          } else {
            const newest = distance <= 8;
            followingRef.current = newest;
            setAtNewest(newest);
          }
          lastScrollHeightRef.current = viewport.scrollHeight;
        }}
        onBottomReached={() => {
          followingRef.current = true;
          setAtNewest(true);
        }}
      >
        <div className={styles.logList} role="log" aria-live="polite" data-at-newest={atNewest}>
          {turns.map((turn) => (
            <TurnView key={turn.turn === 0 ? "setup" : turn.turn} state={state} turn={turn} />
          ))}
        </div>
      </ScrollArea>
      {!atNewest ? (
        <Button
          className={styles.newest}
          size="xs"
          leftSection={<IconArrowDown size={16} aria-hidden="true" />}
          onClick={newest}
        >
          Newest
        </Button>
      ) : null}
    </div>
  );
}

function scalarTableText(
  state: GameState,
  view: PlayerView,
  key: string,
  value: unknown,
): string | null {
  if (
    value === undefined ||
    value === null ||
    Array.isArray(value) ||
    (typeof value === "object" && value !== null)
  ) {
    return null;
  }
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return null;
  }
  return formatValue(state, value, { visible: view }, key);
}

export function tableModel(state: GameState, view: PlayerView): TableModel {
  const values = state.project.derivedValues.flatMap((definition): TableValue[] => {
    if (definition.perSeat === true || definition.audience === "helper") return [];
    if ((definition.pins?.length ?? 0) > 0) return [];
    const text = scalarTableText(state, view, definition.id, view.derivedValues?.[definition.id]);
    return text === null ? [] : [{ key: definition.id, label: definition.name, text }];
  });
  const seatColumns = state.project.derivedValues.flatMap((definition): SeatValueColumn[] => {
    if (definition.perSeat !== true || definition.audience === "helper") return [];
    if ((definition.pins?.length ?? 0) > 0) return [];
    const column: SeatValueColumn = {
      key: definition.id,
      label: definition.name,
      values: state.seats.map((seat) =>
        scalarTableText(
          state,
          view,
          definition.id,
          view.derivedValues?.[`${definition.id}::${seat.id}`],
        ),
      ),
    };
    return column.values.some((value) => value !== null) ? [column] : [];
  });
  return { values, seatColumns, showScores: state.project.scoring?.showScores === true };
}

function hasTableContent(model: TableModel): boolean {
  return model.values.length > 0 || model.seatColumns.length > 0 || model.showScores;
}

export function TableTab({
  state,
  view,
  model,
}: {
  state: GameState;
  view: PlayerView;
  model: TableModel;
}) {
  const ranked = [...state.seats].sort((left, right) => {
    const leftRank = view.ranks?.[left.id] ?? Number.MAX_SAFE_INTEGER;
    const rightRank = view.ranks?.[right.id] ?? Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank;
  });
  return (
    <div className={styles.tableTab}>
      {model.values.length > 0 ? (
        <div className={styles.tableValues}>
          {model.values.map((value) => (
            <div className={styles.valueRow} key={value.key}>
              <Text size="sm" className={styles.valueName}>
                {value.label}
              </Text>
              <Text size="sm" fw={600} className={styles.valueNumber}>
                {value.text}
              </Text>
            </div>
          ))}
        </div>
      ) : null}
      {model.seatColumns.length > 0 ? (
        <MantineTable className={styles.seatValuesTable} withRowBorders={true}>
          <MantineTable.Thead>
            <MantineTable.Tr>
              <MantineTable.Th>Player</MantineTable.Th>
              {model.seatColumns.map((column) => (
                <MantineTable.Th key={column.key}>{column.label}</MantineTable.Th>
              ))}
            </MantineTable.Tr>
          </MantineTable.Thead>
          <MantineTable.Tbody>
            {state.seats.map((seat, row) => (
              <MantineTable.Tr key={seat.id}>
                <MantineTable.Td>{seat.displayName}</MantineTable.Td>
                {model.seatColumns.map((column) => (
                  <MantineTable.Td key={column.key}>{column.values[row] ?? "—"}</MantineTable.Td>
                ))}
              </MantineTable.Tr>
            ))}
          </MantineTable.Tbody>
        </MantineTable>
      ) : null}
      {model.showScores ? (
        <section className={styles.scoreboard} aria-label="Scoreboard">
          <Text size="sm" fw={600}>
            Scoreboard
          </Text>
          <div className={styles.scoreRow}>
            <Text size="xs" className={styles.scoreRank}>
              Rank
            </Text>
            <Text size="xs" className={styles.scoreName}>
              Player
            </Text>
            <Text size="xs" className={styles.scoreNumber}>
              Score
            </Text>
          </div>
          {ranked.map((seat) => (
            <div className={styles.scoreRow} key={seat.id}>
              <Text size="sm" className={styles.scoreRank}>
                {view.ranks?.[seat.id] ?? "—"}
              </Text>
              <Text size="sm" className={styles.scoreName}>
                {seat.displayName}
              </Text>
              <Text size="sm" fw={600} className={styles.scoreNumber}>
                {view.scores?.[seat.id] ?? "—"}
              </Text>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function RulesTab({ state }: { state: GameState }) {
  return (
    <ScrollArea className={styles.rulesScroll} type="auto">
      <Markdown markdown={state.project.rulebook.markdown} />
    </ScrollArea>
  );
}

export function SidePanel({ state, events, view, tableView }: SidePanelProps) {
  const [collapsed, setCollapsed] = useLocalStorage({
    key: "play-side-panel-collapsed",
    defaultValue: false,
  });
  const isCollapsed = collapsed === true;
  const valuesView = tableView ?? view;
  const model = valuesView === null ? null : tableModel(state, valuesView);
  const showTable = model !== null && hasTableContent(model);
  const toggleLabel = isCollapsed ? "Open side panel" : "Collapse side panel";
  const ToggleIcon = isCollapsed ? IconLayoutSidebarRightExpand : IconLayoutSidebarRightCollapse;
  if (isCollapsed) {
    return (
      <aside
        className={`${styles.rightPanel} ${styles.rightPanelCollapsed}`}
        aria-label="Play sidebar"
      >
        <div className={`${styles.panelHeader} ${styles.railHeader}`}>
          <ActionIcon
            variant="subtle"
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={() => setCollapsed(false)}
          >
            <ToggleIcon size={20} aria-hidden="true" />
          </ActionIcon>
        </div>
      </aside>
    );
  }
  return (
    <aside className={styles.rightPanel} aria-label="Play sidebar">
      <Tabs
        defaultValue="log"
        className={styles.tabs}
        style={
          {
            "--tabs-panel-grow": 1,
            "--tabs-display": "flex",
            "--tabs-flex-direction": "column",
          } as CSSProperties
        }
      >
        <div className={styles.panelHeader}>
          <ActionIcon
            variant="subtle"
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={() => setCollapsed(true)}
          >
            <ToggleIcon size={20} aria-hidden="true" />
          </ActionIcon>
          <Tabs.List className={styles.tabsList}>
            <Tabs.Tab value="log" className={styles.tab}>
              <span className={styles.tabContent}>
                <IconList size={16} aria-hidden="true" />
                Log
              </span>
            </Tabs.Tab>
            {showTable ? (
              <Tabs.Tab value="table" className={styles.tab}>
                <span className={styles.tabContent}>
                  <IconTable size={16} aria-hidden="true" />
                  Table
                </span>
              </Tabs.Tab>
            ) : null}
            <Tabs.Tab value="rules" className={styles.tab}>
              <span className={styles.tabContent}>
                <IconBook size={16} aria-hidden="true" />
                Rules
              </span>
            </Tabs.Tab>
          </Tabs.List>
        </div>
        <Tabs.Panel value="log" className={styles.panel}>
          <LogTab state={state} events={events} view={view} />
        </Tabs.Panel>
        {showTable && model !== null && valuesView !== null ? (
          <Tabs.Panel value="table" className={styles.panel}>
            <TableTab state={state} view={valuesView} model={model} />
          </Tabs.Panel>
        ) : null}
        <Tabs.Panel value="rules" className={styles.panel}>
          <RulesTab state={state} />
        </Tabs.Panel>
      </Tabs>
    </aside>
  );
}

export default SidePanel;
