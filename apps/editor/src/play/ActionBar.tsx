import { Button, Paper, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import type { Move } from "@web-bg/engine";
import type { Choices } from "./choices.js";
import styles from "./PlayScreen.module.css";

interface ActionItem {
  move: Move;
  label: string;
  decline: boolean;
  selection?: boolean;
  disabled?: boolean;
  pressed?: boolean | undefined;
  activates?: boolean | undefined;
}

function ActionButton({
  item,
  filled,
  onMove,
  onActivate,
}: {
  item: ActionItem;
  filled: boolean;
  onMove(move: Move): void;
  onActivate?: ((move: Move) => void) | undefined;
}) {
  return (
    <Button
      className={styles.actionButton}
      data-choice={item.decline ? "decline" : item.selection ? "selection" : undefined}
      variant={item.decline ? "subtle" : filled ? "filled" : "default"}
      disabled={item.disabled === true}
      aria-pressed={item.pressed}
      onClick={() => (item.activates === true ? onActivate?.(item.move) : onMove(item.move))}
    >
      {item.label}
    </Button>
  );
}

export interface ActionBarProps {
  choices: Choices;
  selections?: readonly {
    move: Move;
    label: string;
    disabled: boolean;
    pressed?: boolean | undefined;
    activates?: boolean | undefined;
  }[];
  labelFor(move: Move): string | null;
  declineLabel: string;
  instruction: string;
  refusal: string | null;
  prompt?: boolean;
  bottom: number;
  overflowBottom: number;
  onMove(move: Move): void;
  onActivateSelection?: ((move: Move) => void) | undefined;
}

export function ActionBar({
  choices,
  selections = [],
  labelFor,
  declineLabel,
  instruction,
  refusal,
  prompt = false,
  bottom,
  overflowBottom,
  onMove,
  onActivateSelection,
}: ActionBarProps) {
  const items: ActionItem[] = choices.buttons
    .filter((button) => button.offTable === null)
    .map((button) => ({
      move: button.move,
      label: labelFor(button.move) ?? button.label,
      decline: false,
    }));
  items.push(
    ...selections.map((selection) => ({
      move: selection.move,
      label: labelFor(selection.move) ?? selection.label,
      decline: false,
      selection: true,
      disabled: selection.disabled,
      pressed: selection.pressed,
      activates: selection.activates,
    })),
  );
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
              onActivate={onActivateSelection}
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
              onActivate={onActivateSelection}
            />
          ))}
        </div>
      </Paper>
    </>
  );
}

export default ActionBar;
