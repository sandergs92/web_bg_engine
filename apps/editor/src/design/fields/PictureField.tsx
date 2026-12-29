import { useState } from "react";
import type { DragEvent as ReactDragEvent } from "react";
import { ActionIcon, Button, FileInput, Menu, Text } from "@mantine/core";
import { IconPhoto, IconUpload, IconX } from "@tabler/icons-react";

import { assetSource, readPicture } from "../../assets.js";
import type { PictureInput } from "../../assets.js";
import { useDesign } from "../context.js";
import { FieldLabel } from "./Fields.js";
import styles from "./PictureField.module.css";

export interface PictureFieldProps {
  label: string;
  value: string;
  mixed?: boolean;
  /** Show the label, where a piece has more than one picture. */
  showLabel?: boolean;
  onChange: (value: string) => string | null;
  onFile: (picture: PictureInput) => string | null;
}

/** Choose, drop, reuse, or remove a project picture without exposing asset IDs. */
export function PictureField({
  label,
  value,
  mixed = false,
  showLabel = false,
  onChange,
  onFile,
}: PictureFieldProps) {
  const { project, endEdit } = useDesign();
  const [error, setError] = useState<string | null>(null);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const source = assetSource(project, value);
  const assets = project.assets ?? [];
  const missing = value !== "" && source === "";

  function apply(next: string): void {
    const message = onChange(next);
    setError(message);
    if (message === null) endEdit();
  }

  async function choose(file: File): Promise<void> {
    setError(null);
    try {
      const picture = await readPicture(file);
      const message = onFile(picture);
      setError(message);
      if (message === null) endEdit();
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
    if (file !== undefined) void choose(file);
  }

  return (
    <div
      className={styles.field}
      role="group"
      aria-label={label}
      data-mixed={mixed || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={drop}
    >
      {showLabel ? <FieldLabel>{label}</FieldLabel> : null}
      <div className={styles.preview}>
        {source === "" || failedSource === source ? (
          <div className={styles.dropHint}>
            <IconPhoto size={24} />
            <Text size="xs">Drop a picture here or choose a file</Text>
          </div>
        ) : (
          <img
            src={source}
            alt=""
            draggable={false}
            onError={() => {
              setFailedSource(source);
              setError("This picture could not be shown.");
            }}
          />
        )}
        {value === "" ? null : (
          <ActionIcon
            className={styles.removePreview}
            aria-label={`${label} remove`}
            variant="subtle"
            color="danger"
            onClick={() => apply("")}
          >
            <IconX size={16} />
          </ActionIcon>
        )}
      </div>
      <FileInput
        className={styles.file}
        size="sm"
        aria-label={`${label} file`}
        placeholder="Choose a file"
        leftSection={<IconUpload size={16} />}
        value={null}
        onChange={(file) => {
          if (file !== null && typeof file !== "string") void choose(file);
        }}
      />
      {assets.length === 0 ? null : (
        <Menu position="bottom-start" withinPortal>
          <Menu.Target>
            <Button variant="default" leftSection={<IconPhoto size={16} />}>
              Project pictures
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {assets.map((asset) => (
              <Menu.Item key={asset.id} onClick={() => apply(`asset:${asset.id}`)}>
                <span className={styles.menuPicture}>
                  <img src={assetSource(project, `asset:${asset.id}`)} alt="" />
                </span>
                <span>{asset.name}</span>
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      )}
      {mixed ? <Text size="xs">Mixed</Text> : null}
      {error === null && !missing ? null : (
        <Text className={styles.error} size="xs" role="alert">
          {error ?? "This picture could not be shown."}
        </Text>
      )}
    </div>
  );
}
