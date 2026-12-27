import { Button, Drawer, ScrollArea, Switch, Tabs, Text, Textarea } from "@mantine/core";
import { viewFor } from "@web-bg/engine";
import type { GameEvent, GameState, PlayerView } from "@web-bg/engine";
import { nestEvents } from "../play/eventTree.js";
import { eventSentence } from "../eventSentences.js";
import styles from "./DebugDrawer.module.css";

export interface DebugMoveControls {
  moveText: string;
  validationError: string | null;
  onMoveTextChange: (text: string) => void;
  onApplyMove: () => void;
  events: readonly GameEvent[];
  state: GameState;
  visible: PlayerView | null;
  showInternalNames?: boolean;
}

export interface DebugDrawerProps {
  opened: boolean;
  onClose: () => void;
  seeEverything: boolean;
  onSeeEverythingChange: (value: boolean) => void;
  showTimingWindows: boolean;
  onShowTimingWindowsChange: (value: boolean) => void;
  showHelperValues: boolean;
  onShowHelperValuesChange: (value: boolean) => void;
  showInternalNames: boolean;
  onShowInternalNamesChange: (value: boolean) => void;
  seed: number;
  controls: DebugMoveControls | null;
}

interface LogEntry {
  event: GameEvent;
  depth: number;
}

function flattenEvents(nodes: ReturnType<typeof nestEvents>, depth = 0): LogEntry[] {
  return nodes.flatMap((node) => [
    { event: node.event, depth },
    ...flattenEvents(node.children, depth + 1),
  ]);
}

function emptyView(state: GameState, visible: PlayerView | null): PlayerView {
  if (visible !== null) return visible;
  const seat = state.seats[0];
  if (seat === undefined) throw new Error("A debug log requires a player seat.");
  return { ...viewFor(state, seat.id), components: [], zones: [], derivedValues: {} };
}

function logSentence(
  event: GameEvent,
  state: GameState,
  visible: PlayerView,
  seeEverything: boolean,
): string {
  if (seeEverything) return eventSentence(event);
  return eventSentence(state, event, { visible });
}

function withoutDealNumber(events: readonly GameEvent[], seeEverything: boolean): GameEvent[] {
  if (seeEverything) return [...events];
  return events.map((event) => {
    if (event.type !== "game.initialized") return event;
    const payload = { ...event.payload };
    delete payload.seed;
    return { ...event, payload };
  });
}

export function DebugDrawer({
  opened,
  onClose,
  seeEverything,
  onSeeEverythingChange,
  showTimingWindows,
  onShowTimingWindowsChange,
  showHelperValues,
  onShowHelperValuesChange,
  showInternalNames,
  onShowInternalNamesChange,
  seed,
  controls,
}: DebugDrawerProps) {
  const events = controls === null ? [] : withoutDealNumber(controls.events, seeEverything);
  const entries = flattenEvents(nestEvents(events, showTimingWindows)).slice(-300);
  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="bottom"
      size="var(--shell-debug-drawer-height)"
      withOverlay={false}
      closeOnClickOutside={false}
      trapFocus={false}
      withinPortal={false}
      lockScroll={false}
      title="Debug"
      padding="md"
      classNames={{ inner: styles.inner, content: styles.content, body: styles.body }}
    >
      <div className={styles.columns}>
        <div className={styles.switches}>
          <Switch
            label="See everything"
            checked={seeEverything}
            onChange={(event) => onSeeEverythingChange(event.currentTarget.checked)}
          />
          <Switch
            label="Timing windows"
            checked={showTimingWindows}
            onChange={(event) => onShowTimingWindowsChange(event.currentTarget.checked)}
          />
          <Switch
            label="Helper values"
            checked={showHelperValues}
            onChange={(event) => onShowHelperValuesChange(event.currentTarget.checked)}
          />
          <Switch
            label="Internal names"
            checked={showInternalNames}
            onChange={(event) => onShowInternalNamesChange(event.currentTarget.checked)}
          />
          {seeEverything && <Text size="sm">Deal number: {seed}</Text>}
        </div>
        <Tabs
          defaultValue={controls?.validationError != null ? "move" : "log"}
          className={styles.tabs}
        >
          <Tabs.List>
            <Tabs.Tab value="log">Complete log</Tabs.Tab>
            <Tabs.Tab value="move">Move as JSON</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="log" className={styles.panel}>
            {controls === null ? (
              <Text size="sm">Open Play to inspect the log.</Text>
            ) : (
              <ScrollArea className={styles.log} type="auto">
                <ol className={styles.logList}>
                  {entries.map(({ event, depth }) => (
                    <li key={event.sequence} className={styles.logEntry} data-depth={depth}>
                      <Text size="sm">
                        #{event.sequence}{" "}
                        {logSentence(
                          event,
                          controls.state,
                          emptyView(controls.state, controls.visible),
                          seeEverything,
                        )}
                      </Text>
                      {seeEverything ? (
                        <pre className={styles.logJson}>{JSON.stringify(event, null, 2)}</pre>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </ScrollArea>
            )}
          </Tabs.Panel>
          <Tabs.Panel value="move" className={styles.panel}>
            {controls === null ? (
              <Text size="sm">Open Play to play a move.</Text>
            ) : (
              <div className={styles.moveEditor}>
                <Textarea
                  label="Move as JSON"
                  value={controls.moveText}
                  onChange={(event) => controls.onMoveTextChange(event.currentTarget.value)}
                  minRows={5}
                  maxRows={8}
                  autosize
                  classNames={{ input: styles.monoInput }}
                />
                {controls.validationError !== null && (
                  <Text size="sm" className={styles.error} role="alert">
                    {controls.validationError}
                  </Text>
                )}
                <Button
                  className={styles.playMove}
                  disabled={controls.validationError !== null}
                  onClick={controls.onApplyMove}
                >
                  Play this move
                </Button>
              </div>
            )}
          </Tabs.Panel>
        </Tabs>
      </div>
    </Drawer>
  );
}

export default DebugDrawer;
