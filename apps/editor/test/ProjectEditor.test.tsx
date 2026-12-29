import type { Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProjectEditor } from "../src/ProjectEditor.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { updateProjectMetadata } from "../src/projectEdits.js";
import type { ProjectMetadataPatch } from "../src/projectEdits.js";

describe("project metadata edits", () => {
  it("updates all metadata while preserving exact text and other project data", () => {
    const project = createDefaultProject();
    const before = JSON.parse(JSON.stringify(project)) as Project;
    const description = "  Café 東京\nSecond line  ";
    const markdown = "# Règles\n\n保持 é\r\nSecond line";
    const updated = updateProjectMetadata(project, {
      name: "Jeu Café",
      description,
      rulebookMarkdown: markdown,
      rulebookVersion: "2.0 β",
      tableWidth: 612.5,
      tableHeight: 450,
    });

    expect(updated).toMatchObject({
      name: "Jeu Café",
      description,
      table: { width: 612.5, height: 450, snapGrid: null },
      rulebook: { markdown, version: "2.0 β" },
    });
    expect(updated.rulebook.markdown).toBe(markdown);
    expect(updated.description).toBe(description);
    expect(updated.componentDefinitions).toEqual(project.componentDefinitions);
    expect(updated.zoneDefinitions).toEqual(project.zoneDefinitions);
    expect(updated.layouts).toEqual(project.layouts);
    expect(updated.id).toBe(project.id);
    expect(project).toEqual(before);
  });

  it("leaves omitted fields unchanged and deeply detaches the result", () => {
    const project = createDefaultProject();
    const updated = updateProjectMetadata(project, { description: "Partial", tableWidth: 700 });

    expect(updated.name).toBe(project.name);
    expect(updated.rulebook).toEqual(project.rulebook);
    expect(updated.table.height).toBe(project.table.height);
    expect(updated.table.width).toBe(700);
    expect(updated).not.toBe(project);
    expect(updated.table).not.toBe(project.table);
    expect(updated.rulebook).not.toBe(project.rulebook);
    expect(updated.componentDefinitions).not.toBe(project.componentDefinitions);
    expect(updated.componentDefinitions[0]).not.toBe(project.componentDefinitions[0]);
    expect(updated.zoneDefinitions).not.toBe(project.zoneDefinitions);
    expect(updated.layouts).not.toBe(project.layouts);

    updated.componentDefinitions[0]!.size.width = 1;
    updated.rulebook.sources[0]!.version = "changed";
    updated.layouts[0]!.zones[0]!.componentIds.push("changed");
    expect(project.componentDefinitions[0]!.size.width).toBe(300);
    expect(project.rulebook.sources[0]!.version).toBe("1.0.0");
    expect(project.layouts[0]!.zones[0]!.componentIds).toEqual(["board"]);
  });

  it("rejects empty required text and invalid dimensions", () => {
    const project = createDefaultProject();
    const invalidText: ProjectMetadataPatch[] = [
      { name: "" }, { name: "   " }, { rulebookVersion: "" }, { rulebookVersion: "\n" },
    ];
    for (const patch of invalidText) {
      expect(() => updateProjectMetadata(project, patch)).toThrow(/nonempty/);
    }
    const invalidDimensions: ProjectMetadataPatch[] = [
      { tableWidth: 0 }, { tableWidth: -1 }, { tableWidth: NaN }, { tableWidth: Infinity },
      { tableHeight: 0 }, { tableHeight: -1 }, { tableHeight: NaN }, { tableHeight: Infinity },
    ];
    for (const patch of invalidDimensions) {
      expect(() => updateProjectMetadata(project, patch)).toThrow(RangeError);
      expect(() => updateProjectMetadata(project, patch)).toThrow(/positive finite/);
    }
  });
});

describe("ProjectEditor", () => {
  it("server-renders current values and stable labels and input names", () => {
    const project = createDefaultProject();
    project.name = "Café 東京";
    project.description = "A description";
    project.table.width = 612.5;
    project.table.height = 450;
    project.rulebook.version = "β.2";
    project.rulebook.markdown = "# Règles\n\n保持";
    const html = renderToStaticMarkup(<ProjectEditor project={project} onChange={() => undefined} />);

    for (const label of ["Name", "Description", "Table width (mm)", "Table height (mm)", "Rulebook version", "Rulebook Markdown"]) {
      expect(html).toContain(label);
    }
    for (const name of ["name", "description", "tableWidth", "tableHeight", "rulebookVersion", "rulebookMarkdown"]) {
      expect(html).toContain(`name="${name}"`);
    }
    expect(html).toContain('value="Café 東京"');
    expect(html).toContain('value="A description"');
    expect(html).toContain('value="612.5"');
    expect(html).toContain('value="450"');
    expect(html).toContain('value="β.2"');
    expect(html).toContain("# Règles\n\n保持");
    expect(html).toContain("<textarea");
  });
});
