import { Button, Paper, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import type { Move } from "@web-bg/engine";
import type { Choices } from "./choices.js";
import styles from "./PlayScreen.module.css";

interface ActionItem {
  move: Move;
  label: string;
  decline: boolean;
}

function ActionButton({
  item,
  filled,
  onMove,
}: {
  item: ActionItem;
  filled: boolean;
  onMove(move: Move): void;
}) {
  return (
    <Button
      className={styles.actionButton}
      data-choice={item.decline ? "decline" : undefined}
      variant={item.decline ? "subtle" : filled ? "filled" : "default"}
      onClick={() => onMove(item.move)}
    >
      {item.label}
    </Button>
  );
}

export interface ActionBarProps {
  choices: Choices;
  labelFor(move: Move): string | null;
  declineLabel: string;
  instruction: string;
  refusal: string | null;
  prompt?: boolean;
  bottom: number;
  overflowBottom: number;
  onMove(move: Move): void;
}

export function ActionBar({
  choices,
  labelFor,
  declineLabel,
  instruction,
  refusal,
  prompt = false,
  bottom,
  overflowBottom,
  onMove,
}: ActionBarProps) {
  const items: ActionItem[] = choices.buttons
    .filter((button) => button.offTable === null)
    .map((button) => ({
      move: button.move,
      label: labelFor(button.move) ?? button.label,
      decline: false,
    }));
  if (choices.decline !== null) {
    items.push({ move: choices.decline, label: declineLabel, decline: true });
  }
  const first = items.findIndex((item) => !item.decline);
  const wrapped = items.length > 4;
  const mainItems = wrapped ? items.slice(0, 4) : items;
  const overflow = wrapped ? items.slice(4) : [];
  return (
    <>
      {overflow.length > 0 ? (
        <Paper
          className={styles.overflowBar}
          style={{ bottom: overflowBottom }}
          role="region"
          aria-label="More actions"
        >
          {overflow.map((item, index) => (
            <ActionButton
              key={index}
              item={item}
              filled={items.indexOf(item) === first}
              onMove={onMove}
            />
          ))}
        </Paper>
      ) : null}
      <Paper
        className={styles.actionBar}
        style={{ bottom }}
        role="region"
        aria-label="Actions"
        data-prompt={prompt ? "true" : undefined}
      >
        {refusal !== null ? (
          <Text className={styles.refusal} size="sm" role="alert">
            <IconAlertCircle size={18} aria-hidden="true" />
            {refusal}
          </Text>
        ) : (
          <Text
            className={styles.actionInstruction}
            size="sm"
            aria-live="polite"
            title={instruction}
          >
            {instruction}
          </Text>
        )}
        <div className={styles.actionButtons}>
          {mainItems.map((item, index) => (
            <ActionButton
              key={index}
              item={item}
              filled={items.indexOf(item) === first}
              onMove={onMove}
            />
          ))}
        </div>
      </Paper>
    </>
  );
}

export default ActionBar;
