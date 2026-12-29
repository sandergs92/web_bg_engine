import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Button, Popover, Text, UnstyledButton } from "@mantine/core";
import { SYMBOL_NAMES } from "@web-bg/engine";
import type { SymbolName, ValueStyle } from "@web-bg/engine";

import { cardColors } from "../../theme/palette.js";
import { useDesign } from "../context.js";
import { setValueStyle } from "../edits/cardFaces.js";
import { ColorField, FieldGroup, TextField } from "../fields/Fields.js";
import { valuesForAttribute } from "../cardFace/labels.js";
import type { CardValue } from "../cardFace/labels.js";
import { SymbolPicture } from "../cardFace/SymbolPicture.js";
import styles from "./ValueStylesEditor.module.css";

type Mode = "auto" | "text" | "symbol";

function modeFor(style: ValueStyle | undefined): Mode {
  if (style?.symbol !== undefined) return "symbol";
  if (style?.text !== undefined) return "text";
  return "auto";
}

function cleanStyle(style: ValueStyle): ValueStyle | null {
  const result: ValueStyle = {};
  if (style.text !== undefined) result.text = style.text;
  if (style.symbol !== undefined) result.symbol = style.symbol;
  if (style.color !== undefined) result.color = style.color;
  return Object.keys(result).length === 0 ? null : result;
}

function ValueStyleRow({
  value,
  onChange,
  onEndEdit,
  scheme,
}: {
  value: CardValue;
  onChange: (style: ValueStyle | null) => string | null;
  onEndEdit: () => void;
  scheme: "light" | "dark";
}) {
  const [mode, setMode] = useState<Mode>(() => modeFor(value.style));
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [colourOpen, setColourOpen] = useState(false);
  const styleKey = JSON.stringify(value.style);
  useEffect(() => setMode(modeFor(value.style)), [styleKey]);

  function update(nextMode: Mode, patch: Partial<ValueStyle>): string | null {
    const next: ValueStyle = { ...(value.style ?? {}), ...patch };
    if (nextMode === "auto") {
      delete next.text;
      delete next.symbol;
    } else if (nextMode === "text") {
      delete next.symbol;
    } else {
      delete next.text;
    }
    if (patch.color === "") delete next.color;
    setMode(nextMode);
    return onChange(cleanStyle(next));
  }

  function chooseMode(next: string): string | null {
    const actual = next as Mode;
    if (actual === "auto") {
      setAppearanceOpen(false);
      return update("auto", {});
    }
    if (actual === "text") return update("text", { text: value.style?.text ?? value.label });
    return update("symbol", { symbol: value.style?.symbol ?? "heart" });
  }

  function appearance(): ReactNode {
    if (mode === "symbol" && value.style?.symbol !== undefined) {
      return (
        <SymbolPicture name={value.style.symbol} color={value.style.color ?? cardColors.text} />
      );
    }
    if (mode === "text" && value.style?.text !== undefined) {
      return <Text size="xs">{value.style.text || "Empty"}</Text>;
    }
    return <Text size="xs">As it is</Text>;
  }

  return (
    <div className={styles.row}>
      <Text size="sm" className={styles.value}>
        {value.label}
      </Text>
      <Popover
        opened={appearanceOpen}
        onChange={setAppearanceOpen}
        position="bottom-start"
        withinPortal
        width={320}
      >
        <Popover.Target>
          <Button
            className={styles.appearanceButton}
            variant="subtle"
            aria-label={`Appearance of ${value.label}`}
            onClick={() => setAppearanceOpen((open) => !open)}
          >
            {appearance()}
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <div className={styles.popoverContent}>
            <Button variant="subtle" onClick={() => chooseMode("auto")}>
              As it is
            </Button>
            <TextField
              label="Text"
              value={value.style?.text ?? value.label}
              onEndEdit={onEndEdit}
              onChange={(text) => update("text", { text })}
            />
            <div className={styles.symbolGrid} aria-label="Symbols">
              {SYMBOL_NAMES.map((name) => (
                <UnstyledButton
                  key={name}
                  className={styles.symbolButton}
                  aria-label={name}
                  title={name}
                  data-selected={value.style?.symbol === name || undefined}
                  onClick={() => {
                    update("symbol", { symbol: name as SymbolName });
                    setAppearanceOpen(false);
                  }}
                >
                  <SymbolPicture name={name} color={value.style?.color ?? cardColors.text} />
                </UnstyledButton>
              ))}
            </div>
          </div>
        </Popover.Dropdown>
      </Popover>
      <Popover
        opened={colourOpen}
        onChange={setColourOpen}
        position="bottom-end"
        withinPortal
        width={280}
      >
        <Popover.Target>
          <Button
            className={styles.colourButton}
            variant="default"
            aria-label={`Colour of ${value.label}`}
            style={{ backgroundColor: value.style?.color }}
            onClick={() => setColourOpen((open) => !open)}
          />
        </Popover.Target>
        <Popover.Dropdown>
          <ColorField
            label="Colour"
            value={value.style?.color ?? ""}
            scheme={scheme}
            allowEmpty
            placeholder="No colour of its own"
            onEndEdit={onEndEdit}
            onChange={(color) => update(mode, { color })}
          />
        </Popover.Dropdown>
      </Popover>
    </div>
  );
}

export function ValueStylesEditor({
  faceId,
  attributeId,
}: {
  faceId: string;
  attributeId: string;
}) {
  const { project, layoutId, edit, endEdit, scheme, cardSide } = useDesign();
  const values = valuesForAttribute(project, faceId, attributeId, cardSide, layoutId);
  const here = values.filter((value) => value.elsewhere !== true);
  const elsewhere = values.filter((value) => value.elsewhere === true);

  function row(value: CardValue): ReactNode {
    return (
      <ValueStyleRow
        key={value.key}
        value={value}
        scheme={scheme}
        onEndEdit={endEdit}
        onChange={(style) =>
          edit(
            (current) => setValueStyle(current, faceId, attributeId, value.key, style),
            `value-style-${attributeId}-${value.key}`,
          )
        }
      />
    );
  }

  return (
    <FieldGroup title="Show values as">
      <Text size="xs" c="dimmed">
        For all regions of this card face
      </Text>
      {values.length === 0 ? <Text size="sm">No values.</Text> : null}
      {here.map(row)}
      {elsewhere.length === 0 ? null : (
        <Text size="xs" c="dimmed">
          On other cards
        </Text>
      )}
      {elsewhere.map(row)}
    </FieldGroup>
  );
}
