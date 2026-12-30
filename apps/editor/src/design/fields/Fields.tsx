import { useEffect, useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import {
  Accordion,
  ActionIcon,
  Button,
  ColorInput,
  Group,
  MultiSelect,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconPlus, IconTrash } from "@tabler/icons-react";

import { tokens } from "../../theme/tokens.js";
import type { Scheme } from "../../theme/tokens.js";
import styles from "./Fields.module.css";

export interface FieldProps {
  label: string;
  onEndEdit: () => void;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <Text size="sm" fw={500} className={styles.fieldLabel}>
      {children}
    </Text>
  );
}

interface Draft {
  shown: string;
  error: string | null;
  change: (value: string) => void;
  focus: () => void;
  blur: () => void;
}

/** Keep an invalid draft local while the last valid project value stays in place. */
function useDraft(
  value: string,
  apply: (value: string) => string | null,
  onEndEdit: () => void,
  mixed = false,
): Draft {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [mixedEditing, setMixedEditing] = useState(false);
  const accepted = useRef(value);

  useEffect(() => {
    if (!focused && error === null) {
      setDraft(value);
      setMixedEditing(false);
    }
  }, [value, focused, error, mixed]);

  function change(next: string): void {
    setMixedEditing(true);
    setDraft(next);
    const message = apply(next);
    setError(message);
    if (message === null) accepted.current = next;
  }

  function focus(): void {
    setFocused(true);
    if (mixed) setMixedEditing(true);
  }

  function blur(): void {
    setFocused(false);
    onEndEdit();
    if (error === null) {
      setDraft(accepted.current);
      setMixedEditing(false);
    }
  }

  return {
    shown: mixed && !mixedEditing ? "" : draft,
    error,
    change,
    focus,
    blur,
  };
}

export function TextField({
  label,
  value,
  onChange,
  onEndEdit,
  placeholder,
  mixed = false,
  readOnly = false,
  ariaLabel,
  id,
  compact = false,
}: FieldProps & {
  id?: string;
  compact?: boolean;
  value: string;
  onChange: (value: string) => string | null;
  placeholder?: string;
  mixed?: boolean;
  readOnly?: boolean;
  ariaLabel?: string;
}) {
  const draft = useDraft(value, onChange, onEndEdit, mixed);
  return (
    <TextInput
      id={id}
      {...(compact ? {} : { label })}
      aria-label={compact ? (ariaLabel ?? label) : ariaLabel}
      value={draft.shown}
      placeholder={mixed && draft.shown === "" ? "Mixed" : placeholder}
      error={draft.error}
      readOnly={readOnly}
      onChange={(event) => draft.change(event.currentTarget.value)}
      onFocus={draft.focus}
      onBlur={draft.blur}
    />
  );
}

export function LongTextField({
  label,
  value,
  onChange,
  onEndEdit,
  placeholder,
  mixed = false,
  minRows = 3,
}: FieldProps & {
  value: string;
  onChange: (value: string) => string | null;
  placeholder?: string;
  mixed?: boolean;
  minRows?: number;
}) {
  const draft = useDraft(value, onChange, onEndEdit, mixed);
  return (
    <Textarea
      label={label}
      value={draft.shown}
      placeholder={mixed && draft.shown === "" ? "Mixed" : placeholder}
      error={draft.error}
      autosize
      minRows={minRows}
      onChange={(event) => draft.change(event.currentTarget.value)}
      onFocus={draft.focus}
      onBlur={draft.blur}
    />
  );
}

export function NumberField({
  label,
  value,
  onChange,
  onEndEdit,
  unit,
  step = 1,
  min,
  max,
  mixed = false,
  allowDecimal = true,
  decimalPlaces,
  placeholder,
  id,
  compact = false,
  onEmpty,
}: FieldProps & {
  /** Without a label line; the label is read by screen readers only. */
  compact?: boolean;
  id?: string;
  value: number | null;
  onChange: (value: number) => string | null;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  mixed?: boolean;
  allowDecimal?: boolean;
  decimalPlaces?: number;
  placeholder?: string;
  onEmpty?: () => string | null;
}) {
  const draft = useDraft(
    value === null ? "" : String(value),
    (text) => {
      if (text.trim() === "") {
        if (onEmpty !== undefined) return onEmpty();
        return "Enter a number.";
      }
      const parsed = Number(text);
      if (!Number.isFinite(parsed)) return "Enter a valid number.";
      if (!allowDecimal && !Number.isSafeInteger(parsed)) {
        return "Enter a whole number.";
      }
      if (decimalPlaces !== undefined) {
        const factor = 10 ** decimalPlaces;
        if (Math.abs(parsed * factor - Math.round(parsed * factor)) > 1e-8) {
          return `Use at most ${decimalPlaces} decimal places.`;
        }
      }
      if (min !== undefined && parsed < min) return `Use ${min} or more.`;
      if (max !== undefined && parsed > max) return `Use ${max} or less.`;
      return onChange(parsed);
    },
    onEndEdit,
    mixed,
  );
  return (
    <TextInput
      id={id}
      {...(compact ? { "aria-label": label } : { label })}
      value={draft.shown}
      {...(placeholder === undefined && !(mixed && draft.shown === "")
        ? {}
        : { placeholder: mixed && draft.shown === "" ? "Mixed" : placeholder })}
      error={draft.error}
      inputMode={allowDecimal ? "decimal" : "numeric"}
      data-step={step}
      {...(unit === undefined
        ? {}
        : {
            rightSection: (
              <Text size="xs" className={styles.unit}>
                {unit}
              </Text>
            ),
            rightSectionWidth: "auto",
          })}
      onChange={(event) => draft.change(event.currentTarget.value)}
      onFocus={draft.focus}
      onBlur={draft.blur}
      onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const current = Number(draft.shown);
        const base = Number.isFinite(current) ? current : (value ?? 0);
        const next = base + (event.key === "ArrowUp" ? step : -step);
        draft.change(String(next));
      }}
    />
  );
}

export function SelectField({
  label,
  value,
  data,
  onChange,
  onEndEdit,
  placeholder,
  mixed = false,
  disabled = false,
  keepValueOnNull = false,
  id,
}: FieldProps & {
  id?: string;
  value: string | null;
  data: readonly { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => string | null;
  placeholder?: string;
  mixed?: boolean;
  disabled?: boolean;
  /** Keep the current choice when a select reports null for an unchanged option. */
  keepValueOnNull?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing && error === null) setDraft(value);
  }, [value, editing, error]);
  return (
    <Select
      id={id}
      label={label}
      value={mixed && !editing ? "" : (draft ?? "")}
      data={data}
      placeholder={mixed && !editing ? "Mixed" : placeholder}
      error={error}
      disabled={disabled}
      onFocus={() => {
        setEditing(true);
      }}
      onBlur={() => {
        setEditing(mixed && error !== null);
        onEndEdit();
      }}
      onChange={(next) => {
        if (next === null && keepValueOnNull) {
          setDraft(value);
          setEditing(false);
          onEndEdit();
          return;
        }
        const actual = next ?? "";
        setDraft(actual);
        setEditing(true);
        setError(onChange(actual));
      }}
    />
  );
}

export function MultiSelectField({
  label,
  value,
  data,
  onChange,
  onEndEdit,
  mixed = false,
}: FieldProps & {
  value: readonly string[];
  data: readonly { value: string; label: string }[];
  onChange: (value: string[]) => string | null;
  mixed?: boolean;
}) {
  const [draft, setDraft] = useState<string[]>([...value]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const valueKey = value.join("\u0000");
  useEffect(() => {
    if (!editing && error === null) setDraft([...value]);
  }, [valueKey, editing, error]);
  return (
    <MultiSelect
      label={label}
      data={data}
      value={mixed && !editing ? [] : draft}
      placeholder={mixed && !editing ? "Mixed" : undefined}
      error={error}
      onFocus={() => setEditing(true)}
      onBlur={() => {
        setEditing(mixed && error !== null);
        onEndEdit();
      }}
      onChange={(next) => {
        setDraft(next);
        setEditing(true);
        setError(onChange(next));
      }}
    />
  );
}

export function SwitchField({
  label,
  value,
  onChange,
  onEndEdit,
  mixed = false,
}: FieldProps & {
  value: boolean;
  onChange: (value: boolean) => string | null;
  mixed?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      {mixed ? <Text size="xs">Mixed</Text> : null}
      <Switch
        label={label}
        checked={mixed ? false : value}
        error={error}
        onBlur={onEndEdit}
        onChange={(event) => setError(onChange(event.currentTarget.checked))}
      />
    </div>
  );
}

export function SegmentedField({
  label,
  value,
  data,
  onChange,
  onEndEdit,
  mixed = false,
}: FieldProps & {
  value: string;
  data: readonly { value: string; label: string }[];
  onChange: (value: string) => string | null;
  mixed?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing && error === null) setDraft(value);
  }, [value, editing, error]);
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      {mixed && !editing ? <Text size="xs">Mixed</Text> : null}
      <SegmentedControl
        className={styles.segmented}
        aria-label={label}
        value={mixed && !editing ? "" : draft}
        data={data}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          setEditing(mixed && error !== null);
          onEndEdit();
        }}
        onChange={(next) => {
          setDraft(String(next));
          setEditing(true);
          setError(onChange(String(next)));
        }}
      />
      {error === null ? null : <Text size="xs">{error}</Text>}
    </div>
  );
}

export interface PictureOption {
  value: string;
  label: string;
  icon?: ComponentType<{ size?: number | string }>;
  picture?: ReactNode;
}

export function PictureChoice({
  label,
  value,
  options,
  onChange,
  onEndEdit,
  mixed = false,
}: FieldProps & {
  value: string;
  options: readonly PictureOption[];
  onChange: (value: string) => string | null;
  mixed?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      {mixed ? <Text size="xs">Mixed</Text> : null}
      <div className={styles.pictureGrid}>
        {options.map((option) => {
          const Icon = option.icon;
          const selected = !mixed && value === option.value;
          return (
            <UnstyledButton
              key={option.value}
              className={styles.pictureButton}
              data-selected={selected || undefined}
              aria-pressed={selected}
              onBlur={onEndEdit}
              onClick={() => {
                setError(onChange(option.value));
                onEndEdit();
              }}
            >
              <span className={styles.pictureContent}>
                <span className={styles.pictureImage}>
                  {option.picture ?? (Icon === undefined ? null : <Icon size={20} />)}
                </span>
                <span className={styles.pictureLabel}>{option.label}</span>
              </span>
            </UnstyledButton>
          );
        })}
      </div>
      {error === null ? null : <Text size="xs">{error}</Text>}
    </div>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  onEndEdit,
  scheme,
  mixed = false,
  allowEmpty = false,
  placeholder,
}: FieldProps & {
  value: string;
  onChange: (value: string) => string | null;
  scheme: Scheme;
  mixed?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
}) {
  const draft = useDraft(
    value,
    (next) =>
      next.trim() === "" ? (allowEmpty ? onChange("") : "Choose a colour.") : onChange(next),
    onEndEdit,
    mixed,
  );
  const swatches = [
    ...tokens.seats[scheme].map((seat) => seat.fill),
    ...tokens.card.backs.flatMap((back) => [back.background, back.accent]),
  ];
  return (
    <ColorInput
      label={label}
      value={draft.shown}
      placeholder={mixed && draft.shown === "" ? "Mixed" : placeholder}
      error={draft.error}
      swatches={draft.shown === "" ? swatches : [...swatches, draft.shown]}
      onChange={draft.change}
      onFocus={draft.focus}
      onBlur={draft.blur}
    />
  );
}

export function SliderField({
  label,
  value,
  onChange,
  onEndEdit,
  min = 1,
  max = 100,
  step = 0.5,
  unit = "mm",
}: FieldProps & {
  value: number;
  onChange: (value: number) => string | null;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <Group gap="sm" wrap="nowrap">
        <Slider
          aria-label={label}
          thumbLabel={label}
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ flex: 1 }}
          onChange={(next) => setError(onChange(next))}
          onChangeEnd={onEndEdit}
        />
        <div style={{ width: 88 }}>
          <NumberField
            compact
            label={`${label}, exact`}
            value={value}
            unit={unit}
            step={step}
            decimalPlaces={2}
            min={min}
            onEndEdit={onEndEdit}
            onChange={onChange}
          />
        </div>
      </Group>
      {error === null ? null : <Text size="xs">{error}</Text>}
    </div>
  );
}

export function FieldGroup({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  if (action === undefined) {
    return (
      <section className={styles.group}>
        <Title order={2}>{title}</Title>
        <Stack gap="md">{children}</Stack>
      </section>
    );
  }
  return (
    <section className={styles.group}>
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>{title}</Title>
        {action}
      </Group>
      <Stack gap="md">{children}</Stack>
    </section>
  );
}

export function Pair({ children }: { children: ReactNode }) {
  return <div className={styles.pair}>{children}</div>;
}

export function Advanced({ children }: { children: ReactNode }) {
  return (
    <Accordion defaultValue="" className={styles.advanced}>
      <Accordion.Item value="advanced">
        <Accordion.Control>Advanced</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="md">{children}</Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

export function ListField({
  title,
  children,
  onAdd,
  addLabel = "Add",
  empty,
}: {
  title: string;
  children: ReactNode;
  onAdd?: (() => void) | undefined;
  addLabel?: string | undefined;
  empty?: string | undefined;
}) {
  return (
    <FieldGroup title={title}>
      {empty !== undefined ? <Text size="sm">{empty}</Text> : null}
      <Stack gap="sm">{children}</Stack>
      {onAdd === undefined ? null : (
        <Button variant="subtle" leftSection={<IconPlus size={16} />} onClick={onAdd}>
          {addLabel}
        </Button>
      )}
    </FieldGroup>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <ActionIcon aria-label={label} variant="subtle" color="danger" onClick={onClick}>
      <IconTrash size={16} />
    </ActionIcon>
  );
}
