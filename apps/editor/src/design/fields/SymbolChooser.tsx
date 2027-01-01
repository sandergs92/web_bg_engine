import { useRef, useState } from "react";
import type { ReactNode } from "react";
import type { DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  ActionIcon,
  Button,
  FileInput,
  Menu,
  Popover,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { IconCopy, IconDots, IconPencil, IconTrash, IconUpload } from "@tabler/icons-react";
import { SYMBOL_NAMES } from "@web-bg/engine";

import {
  assetUseCount,
  deleteAsset,
  readPicture,
  renameAsset,
  setAssetOneColour,
} from "../../assets.js";
import type { PictureInput } from "../../assets.js";
import { SymbolPicture } from "../cardFace/SymbolPicture.js";
import { tablePalette } from "../../theme/palette.js";
import { useDesign } from "../context.js";
import { EditError } from "../edit.js";
import { duplicatePicture } from "../edits/pictures.js";
import styles from "./SymbolChooser.module.css";

export interface SymbolChooserProps {
  label: string;
  value?: string;
  mixed?: boolean;
  onChange: (reference: string) => string | null;
  onFile: (picture: PictureInput) => string | null;
  onEndEdit: () => void;
  /** Extra mode controls, such as automatic or text appearance. */
  children?: ReactNode;
  preview?: ReactNode;
  allowEmpty?: boolean;
}

interface Choice {
  reference: string;
  label: string;
}

function symbolLabel(name: string): string {
  return `${name[0]!.toUpperCase()}${name.slice(1)}`;
}

/** The single symbol picker shared by value styles and piece symbols. */
export function SymbolChooser({
  label,
  value = "",
  mixed = false,
  onChange,
  onFile,
  onEndEdit,
  children,
  preview,
  allowEmpty = false,
}: SymbolChooserProps) {
  const { project, edit, endEdit, scheme } = useDesign();
  const paletteText = tablePalette(scheme).text;
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(0);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const assets = project.assets ?? [];
  const choices: Choice[] = [
    ...SYMBOL_NAMES.map((name) => ({ reference: name, label: symbolLabel(name) })),
    ...assets.map((asset) => ({
      reference: `asset:${asset.id}`,
      label: asset.name,
    })),
  ];

  function apply(reference: string): void {
    const message = onChange(reference);
    setError(message);
    if (message === null) {
      onEndEdit();
      setOpened(false);
    }
  }

  function manage(update: (current: typeof project) => typeof project, key: string): string | null {
    const message = edit((current) => {
      try {
        return update(current);
      } catch (cause) {
        if (cause instanceof Error) throw new EditError(cause.message);
        throw cause;
      }
    }, key);
    setError(message);
    if (message === null) endEdit();
    return message;
  }

  async function chooseFile(file: File): Promise<void> {
    setError(null);
    try {
      const picture = await readPicture(file);
      const message = onFile(picture);
      setError(message);
      if (message === null) {
        onEndEdit();
        setOpened(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This picture could not be shown.");
    }
  }

  function drop(event: ReactDragEvent<HTMLDivElement>): void {
    event.preventDefault();
    event.stopPropagation();
    const files = event.dataTransfer.files;
    if (files.length !== 1) {
      setError("Drop one picture at a time.");
      return;
    }
    const file = files[0];
    if (file !== undefined) void chooseFile(file);
  }

  function focusChoice(index: number): void {
    const next = Math.max(0, Math.min(choices.length - 1, index));
    setFocused(next);
    buttons.current[next]?.focus();
  }

  function choiceKeys(event: ReactKeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      focusChoice(index + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      focusChoice(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusChoice(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusChoice(choices.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const choice = choices[index];
      if (choice !== undefined) apply(choice.reference);
    }
  }

  function choiceButton(choice: Choice, index: number): ReactNode {
    const selected = !mixed && value === choice.reference;
    return (
      <UnstyledButton
        key={choice.reference}
        ref={(element) => {
          buttons.current[index] = element;
        }}
        className={styles.choice}
        data-selected={selected || undefined}
        aria-label={choice.label}
        aria-pressed={selected}
        title={choice.label}
        tabIndex={focused === index ? 0 : -1}
        onFocus={() => setFocused(index)}
        onKeyDown={(event) => choiceKeys(event, index)}
        onClick={() => apply(choice.reference)}
      >
        <SymbolPicture name={choice.reference} color={paletteText} assetRevision={project.assets} />
      </UnstyledButton>
    );
  }

  function pictureMenu(asset: (typeof assets)[number]): ReactNode {
    const count = assetUseCount(project, asset.id);
    return (
      <Menu
        position="bottom-end"
        withinPortal={false}
        opened={menuOpen === asset.id}
        onChange={(open) => setMenuOpen(open ? asset.id : null)}
      >
        <Menu.Target>
          <ActionIcon
            className={styles.pictureMenu}
            variant="subtle"
            aria-label={`${asset.name} options`}
            title={`${asset.name} options`}
          >
            <IconDots size={16} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>
            {count === 0 ? "Unused" : `Used by ${count} ${count === 1 ? "location" : "locations"}`}
          </Menu.Label>
          <Menu.Item
            onClick={() =>
              manage(
                (current) => setAssetOneColour(current, asset.id, asset.oneColour !== true),
                `picture-colour:${asset.id}`,
              )
            }
          >
            In one colour
          </Menu.Item>
          <Menu.Item
            leftSection={<IconPencil size={16} />}
            onClick={() => {
              setRenaming(asset.id);
              setRenameValue(asset.name);
              setError(null);
            }}
          >
            Rename
          </Menu.Item>
          <Menu.Item
            leftSection={<IconCopy size={16} />}
            onClick={() =>
              manage(
                (current) => duplicatePicture(current, asset.id),
                `picture-duplicate:${asset.id}`,
              )
            }
          >
            Duplicate
          </Menu.Item>
          <Menu.Item
            color="danger"
            leftSection={<IconTrash size={16} />}
            onClick={() =>
              manage((current) => deleteAsset(current, asset.id), `picture-delete:${asset.id}`)
            }
          >
            Delete
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    );
  }

  function commitRename(): void {
    if (renaming === null) return;
    const message = manage(
      (current) => renameAsset(current, renaming, renameValue),
      `picture-rename:${renaming}`,
    );
    if (message === null) setRenaming(null);
  }

  return (
    <Popover
      opened={opened}
      onChange={(open) => {
        setOpened(open);
        if (!open) setMenuOpen(null);
      }}
      position="left"
      withinPortal
      width={340}
    >
      <Popover.Target>
        <Button
          className={styles.target}
          variant="subtle"
          aria-label={label}
          onClick={() => {
            setError(null);
            setOpened((current) => !current);
          }}
          onKeyDown={(event) => {
            if (opened || (event.key !== "ArrowDown" && event.key !== "Enter")) return;
            event.preventDefault();
            setError(null);
            setOpened(true);
            setFocused(0);
            window.setTimeout(() => buttons.current[0]?.focus(), 0);
          }}
        >
          {preview ??
            (mixed ? (
              <Text size="xs">Mixed</Text>
            ) : value !== "" ? (
              <SymbolPicture name={value} color={paletteText} assetRevision={project.assets} />
            ) : (
              <Text size="xs">Choose symbol</Text>
            ))}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <div
          className={styles.content}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }}
          onDrop={drop}
        >
          {children}
          {allowEmpty ? (
            <Button variant="subtle" onClick={() => apply("")}>
              No symbol
            </Button>
          ) : null}
          <Text size="sm" fw={500}>
            Symbols
          </Text>
          <div className={styles.grid} role="group" aria-label="Symbols">
            {SYMBOL_NAMES.map((name, index) =>
              choiceButton({ reference: name, label: symbolLabel(name) }, index),
            )}
          </div>
          <Text size="sm" fw={500}>
            Your pictures
          </Text>
          <div className={styles.pictureGrid} role="group" aria-label="Your pictures">
            {assets.map((asset, index) => {
              const choiceIndex = SYMBOL_NAMES.length + index;
              return (
                <div className={styles.pictureChoice} key={asset.id}>
                  {choiceButton({ reference: `asset:${asset.id}`, label: asset.name }, choiceIndex)}
                  {pictureMenu(asset)}
                </div>
              );
            })}
          </div>
          <FileInput
            className={styles.addPicture}
            size="sm"
            aria-label="Add picture"
            placeholder="Add picture…"
            leftSection={<IconUpload size={16} />}
            value={null}
            onChange={(file) => {
              if (file !== null && typeof file !== "string") void chooseFile(file);
            }}
          />
          {renaming === null ? null : (
            <TextInput
              label="Rename picture"
              value={renameValue}
              autoFocus
              error={error}
              onChange={(event) => {
                setRenameValue(event.currentTarget.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitRename();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setRenaming(null);
                }
              }}
              onBlur={commitRename}
            />
          )}
          {error === null || renaming !== null ? null : (
            <Text className={styles.error} size="xs" role="alert">
              {error}
            </Text>
          )}
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
