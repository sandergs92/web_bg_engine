import { Button, FileButton, Menu, Tooltip } from "@mantine/core";
import {
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconFolderPlus,
  IconPencil,
  IconUpload,
} from "@tabler/icons-react";
import { samples } from "../samples/index.js";
import type { AutosaveStatus } from "./useAutosave.js";
import styles from "./ProjectMenu.module.css";

export interface ProjectMenuProps {
  projectName: string;
  sampleId: string | null;
  onNewProject: () => void;
  onSample: (id: string) => void;
  onImport: (file: File) => void;
  onExport: () => void;
  onRename: () => void;
  saveStatus?: AutosaveStatus;
}

export function ProjectMenu({
  projectName,
  sampleId,
  onNewProject,
  onSample,
  onImport,
  onExport,
  onRename,
  saveStatus = "saved",
}: ProjectMenuProps) {
  return (
    <Menu position="bottom-start" shadow="lg" withinPortal>
      <Menu.Target>
        <Tooltip label={projectName} position="bottom-start">
          <Button
            variant="subtle"
            className={styles.projectButton}
            rightSection={<IconChevronDown size={16} />}
            aria-label={`Project: ${projectName}`}
          >
            <span className={styles.projectName}>{projectName}</span>
          </Button>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconFolderPlus size={16} />} onClick={onNewProject}>
          New project…
        </Menu.Item>
        <Menu.Label>Samples</Menu.Label>
        {samples.map((sample) => (
          <Menu.Item
            key={sample.id}
            onClick={() => onSample(sample.id)}
            rightSection={sample.id === sampleId ? <IconCheck size={16} /> : undefined}
          >
            {sample.name}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <FileButton
          accept=".json"
          onChange={(file) => {
            if (file !== null) onImport(file);
          }}
        >
          {(props) => (
            <Menu.Item leftSection={<IconUpload size={16} />} onClick={props.onClick}>
              Import…
            </Menu.Item>
          )}
        </FileButton>
        <Menu.Item leftSection={<IconDownload size={16} />} onClick={onExport}>
          Export
        </Menu.Item>
        <Menu.Item leftSection={<IconPencil size={16} />} onClick={onRename}>
          Rename…
        </Menu.Item>
        <Menu.Divider />
        {saveStatus === "saved" && <Menu.Label>Saved in this browser</Menu.Label>}
        {saveStatus === "failed" && (
          <Menu.Label>
            Saving failed. Export your project to keep a copy.
          </Menu.Label>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

export default ProjectMenu;
