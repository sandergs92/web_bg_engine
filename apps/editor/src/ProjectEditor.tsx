import { useState } from "react";
import type { Project } from "@web-bg/engine";

import { updateProjectMetadata } from "./projectEdits.js";
import type { ProjectMetadataPatch } from "./projectEdits.js";

export interface ProjectEditorProps {
  project: Project;
  onChange: (project: Project) => void;
}

export function ProjectEditor({ project, onChange }: ProjectEditorProps) {
  const [error, setError] = useState<string | null>(null);

  const edit = (patch: ProjectMetadataPatch): void => {
    let updated: Project;
    try {
      updated = updateProjectMetadata(project, patch);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid project metadata.");
      return;
    }
    setError(null);
    onChange(updated);
  };

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <div>
        <label htmlFor="project-name">Name</label>
        <input
          id="project-name"
          name="name"
          type="text"
          value={project.name}
          onChange={(event) => edit({ name: event.currentTarget.value })}
        />
      </div>
      <div>
        <label htmlFor="project-description">Description</label>
        <input
          id="project-description"
          name="description"
          type="text"
          value={project.description}
          onChange={(event) => edit({ description: event.currentTarget.value })}
        />
      </div>
      <div>
        <label htmlFor="project-table-width">Table width (mm)</label>
        <input
          id="project-table-width"
          name="tableWidth"
          type="number"
          step="any"
          value={project.table.width}
          onChange={(event) => edit({ tableWidth: event.currentTarget.valueAsNumber })}
        />
      </div>
      <div>
        <label htmlFor="project-table-height">Table height (mm)</label>
        <input
          id="project-table-height"
          name="tableHeight"
          type="number"
          step="any"
          value={project.table.height}
          onChange={(event) => edit({ tableHeight: event.currentTarget.valueAsNumber })}
        />
      </div>
      <div>
        <label htmlFor="project-rulebook-version">Rulebook version</label>
        <input
          id="project-rulebook-version"
          name="rulebookVersion"
          type="text"
          value={project.rulebook.version}
          onChange={(event) => edit({ rulebookVersion: event.currentTarget.value })}
        />
      </div>
      <div>
        <label htmlFor="project-rulebook-markdown">Rulebook Markdown</label>
        <textarea
          id="project-rulebook-markdown"
          name="rulebookMarkdown"
          value={project.rulebook.markdown}
          onChange={(event) => edit({ rulebookMarkdown: event.currentTarget.value })}
        />
      </div>
      {error === null ? null : <p role="alert">{error}</p>}
    </form>
  );
}
