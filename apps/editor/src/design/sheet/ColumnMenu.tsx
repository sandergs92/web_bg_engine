import { useEffect, useState } from "react";
import { ActionIcon, Button, Group, Menu, Modal, Text, TextInput } from "@mantine/core";
import type { AttributeType, ComponentType, Project } from "@web-bg/engine";

import { useDesign } from "../context.js";
import type { Edit } from "../edit.js";
import {
  convertAttributeType,
  deleteAttribute,
  moveAttribute,
  renameAttribute,
  setAttributeAudience,
  setAttributeOptional,
} from "../edits/pieces.js";
import { usedBy } from "../edits/usedBy.js";
import {
  CheckIcon,
  ColumnMenuIcon,
  CopyIcon,
  DeleteIcon,
  HidePlayersIcon,
  MoveLeftIcon,
  MoveRightIcon,
  PlayersIcon,
  RenameIcon,
} from "../icons.js";
import type { SheetColumn } from "./columns.js";

interface Action {
  kind: "rename" | "delete";
  column: SheetColumn;
}

function kindLabel(type: AttributeType): string {
  if (type === "number") return "number";
  if (type === "boolean") return "yes or no";
  return "text";
}

export function ColumnMenu({
  column,
  columns,
  kind,
  onCopy,
  onNotice,
  openSignal = 0,
}: {
  column: SheetColumn;
  columns: readonly SheetColumn[];
  kind: ComponentType;
  onCopy?: (column: SheetColumn) => void;
  onNotice: (text: string) => void;
  openSignal?: number;
}) {
  const { project, edit } = useDesign();
  const [action, setAction] = useState<Action | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    setOpened(openSignal > 0);
  }, [openSignal]);
  const attribute = column.kind === "attribute" && column.attributeId !== undefined;
  if (!attribute && onCopy === undefined) return null;
  const definition = project.componentDefinitions
    .filter((piece) => piece.type === kind)
    .flatMap((piece) => piece.attributes)
    .find((candidate) => candidate.id === column.attributeId);
  const attributeColumns = columns.filter((candidate) => candidate.kind === "attribute");
  const index = attributeColumns.findIndex((candidate) => candidate.id === column.id);
  const visible = definition?.audience !== "helper";
  const optional = definition?.optional === true;

  function run(editProject: Edit, after?: () => void): void {
    const message = edit(editProject);
    if (message !== null) {
      setError(message);
      onNotice(message);
      return;
    }
    setError(null);
    setAction(null);
    after?.();
  }

  function openRename(): void {
    setName(column.name);
    setError(null);
    setAction({ kind: "rename", column });
  }

  function requestDelete(): void {
    if (column.attributeId === undefined) return;
    const uses = usedBy(project, {
      kind: "attribute",
      id: column.attributeId,
      pieceType: kind,
    });
    if (uses.length === 0) {
      run((current) => deleteAttribute(current, kind, column.attributeId!));
      return;
    }
    setError(null);
    setAction({ kind: "delete", column });
  }

  function changeKind(type: AttributeType): void {
    if (column.attributeId === undefined) return;
    let skipped = 0;
    const message = edit((current) => {
      const result = convertAttributeType(current, kind, column.attributeId!, type);
      skipped = result.skipped;
      return result.project;
    });
    if (message !== null) {
      setError(message);
      onNotice(message);
      return;
    }
    if (skipped > 0) {
      onNotice(
        `${skipped} ${skipped === 1 ? "value" : "values"} could not be read as ${kindLabel(type)}; ${
          skipped === 1 ? "it was" : "they were"
        } reset.`,
      );
    }
  }

  function togglePlayers(): void {
    if (column.attributeId === undefined) return;
    run((current) =>
      setAttributeAudience(current, kind, column.attributeId!, visible ? "helper" : "players"),
    );
  }

  function toggleOptional(): void {
    if (column.attributeId === undefined) return;
    run((current) =>
      setAttributeOptional(current, kind, column.attributeId!, !optional),
    );
  }

  const uses =
    action?.kind === "delete" && column.attributeId !== undefined
      ? usedBy(project, { kind: "attribute", id: column.attributeId, pieceType: kind })
      : [];

  return (
    <>
      <Menu position="bottom-end" withinPortal opened={opened} onChange={setOpened}>
        <Menu.Target>
          <ActionIcon
            aria-label={`Actions for ${column.name}`}
            tabIndex={-1}
            variant="subtle"
            size="xs"
          >
            <ColumnMenuIcon size={16} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {onCopy !== undefined ? (
            <Menu.Item leftSection={<CopyIcon size={16} />} onClick={() => onCopy(column)}>
              Copy with column names
            </Menu.Item>
          ) : null}
          {!attribute ? null : (
            <>
              <Menu.Item leftSection={<RenameIcon size={16} />} onClick={openRename}>
                Rename
              </Menu.Item>
              <Menu.Label>Kind</Menu.Label>
              <Menu.Item
                rightSection={definition?.type === "string" ? <CheckIcon size={16} /> : undefined}
                onClick={() => changeKind("string")}
              >
                Text
              </Menu.Item>
              <Menu.Item
                rightSection={definition?.type === "number" ? <CheckIcon size={16} /> : undefined}
                onClick={() => changeKind("number")}
              >
                Number
              </Menu.Item>
              <Menu.Item
                rightSection={definition?.type === "boolean" ? <CheckIcon size={16} /> : undefined}
                onClick={() => changeKind("boolean")}
              >
                Yes or no
              </Menu.Item>
              <Menu.Item
                rightSection={optional ? <CheckIcon size={16} /> : undefined}
                onClick={toggleOptional}
              >
                May be empty
              </Menu.Item>
              <Menu.Item
                leftSection={visible ? <PlayersIcon size={16} /> : <HidePlayersIcon size={16} />}
                onClick={togglePlayers}
              >
                Players see this: {visible ? "yes" : "no"}
              </Menu.Item>
              <Menu.Item
                leftSection={<MoveLeftIcon size={16} />}
                disabled={index <= 0}
                onClick={() =>
                  run((current: Project) =>
                    moveAttribute(current, kind, column.attributeId!, "left"),
                  )
                }
              >
                Move left
              </Menu.Item>
              <Menu.Item
                leftSection={<MoveRightIcon size={16} />}
                disabled={index >= attributeColumns.length - 1}
                onClick={() =>
                  run((current: Project) =>
                    moveAttribute(current, kind, column.attributeId!, "right"),
                  )
                }
              >
                Move right
              </Menu.Item>
              <Menu.Item
                color="danger"
                leftSection={<DeleteIcon size={16} />}
                onClick={requestDelete}
              >
                Delete
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>
      <Modal
        opened={action?.kind === "rename"}
        onClose={() => setAction(null)}
        title={`Rename ${action?.column.name ?? "column"}`}
        centered
      >
        <TextInput
          label="Column name"
          value={name}
          error={error ?? undefined}
          autoFocus
          onChange={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && action?.kind === "rename") {
              run((current) => renameAttribute(current, kind, action.column.attributeId!, name));
            }
          }}
        />
        <Group justify="flex-end" mt="md">
          <Button variant="subtle" onClick={() => setAction(null)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (action?.kind === "rename") {
                run((current) => renameAttribute(current, kind, action.column.attributeId!, name));
              }
            }}
          >
            Rename
          </Button>
        </Group>
      </Modal>
      <Modal
        opened={action?.kind === "delete"}
        onClose={() => setAction(null)}
        title={`Delete ${action?.column.name ?? "column"}?`}
        centered
      >
        <Text>Used by {uses.join(", ")}. Delete it anyway?</Text>
        {error !== null ? <Text role="alert">{error}</Text> : null}
        <Group justify="flex-end" mt="md">
          <Button variant="subtle" onClick={() => setAction(null)}>
            Cancel
          </Button>
          <Button
            color="danger"
            onClick={() => {
              if (action?.kind === "delete") {
                run((current) => deleteAttribute(current, kind, action.column.attributeId!));
              }
            }}
          >
            Delete
          </Button>
        </Group>
      </Modal>
    </>
  );
}
