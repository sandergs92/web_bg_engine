import type { Project } from "@web-bg/engine";

import { Markdown } from "../../play/markdown.js";
import { useDesign } from "../context.js";
import { setProjectField } from "../edits/project.js";
import {
  FieldGroup,
  FieldLabel,
  LongTextField,
  NumberField,
  Pair,
  SegmentedField,
} from "../fields/Fields.js";

function playerRange(project: Project, seatCount: number) {
  return (
    project.seatRange ?? {
      minimum: Math.max(1, seatCount),
      maximum: Math.max(1, seatCount),
    }
  );
}

function ProjectBasicsInspector() {
  const { project, edit, endEdit } = useDesign();
  return (
    <FieldGroup title="Project">
      <LongTextField
        label="Description"
        value={project.description}
        onEndEdit={endEdit}
        onChange={(description) =>
          edit((current) => setProjectField(current, { description }), "project-description")
        }
      />
    </FieldGroup>
  );
}

function ProjectDetailsInspector() {
  const { project, seats, edit, endEdit } = useDesign();
  const range = playerRange(project, seats.length);
  const snap = project.table.snapGrid;
  return (
    <>
      <FieldGroup title="Players and table">
        <Pair>
          <NumberField
            label="From"
            value={range.minimum}
            unit="players"
            min={1}
            onEndEdit={endEdit}
            onChange={(minimum) =>
              edit(
                (current) =>
                  setProjectField(current, {
                    playersMinimum: minimum,
                    playersMaximum: playerRange(current, seats.length).maximum,
                  }),
                "project-players-minimum",
              )
            }
          />
          <NumberField
            label="To"
            value={range.maximum}
            unit="players"
            min={1}
            onEndEdit={endEdit}
            onChange={(maximum) =>
              edit(
                (current) =>
                  setProjectField(current, {
                    playersMinimum: playerRange(current, seats.length).minimum,
                    playersMaximum: maximum,
                  }),
                "project-players-maximum",
              )
            }
          />
        </Pair>
        <Pair>
          <NumberField
            label="Width"
            value={project.table.width}
            unit="mm"
            min={0.1}
            onEndEdit={endEdit}
            onChange={(width) =>
              edit((current) => setProjectField(current, { tableWidth: width }), "table-width")
            }
          />
          <NumberField
            label="Height"
            value={project.table.height}
            unit="mm"
            min={0.1}
            onEndEdit={endEdit}
            onChange={(height) =>
              edit((current) => setProjectField(current, { tableHeight: height }), "table-height")
            }
          />
        </Pair>
        <SegmentedField
          label="Grid step"
          value={snap === null ? "automatic" : "size"}
          data={[
            { value: "automatic", label: "Automatic" },
            { value: "size", label: "Size" },
          ]}
          onEndEdit={endEdit}
          onChange={(mode) =>
            edit(
              (current) =>
                setProjectField(current, {
                  snapGrid:
                    mode === "automatic"
                      ? null
                      : (current.table.snapGrid ?? { width: 10, height: 10 }),
                }),
              `project-grid-${mode}`,
            )
          }
        />
        {snap === null ? null : (
          <Pair>
            <NumberField
              label="Grid width"
              value={snap.width}
              unit="mm"
              min={0.1}
              onEndEdit={endEdit}
              onChange={(width) =>
                edit(
                  (current) =>
                    setProjectField(current, {
                      snapGrid: { width, height: current.table.snapGrid?.height ?? 10 },
                    }),
                  "grid-width",
                )
              }
            />
            <NumberField
              label="Grid height"
              value={snap.height}
              unit="mm"
              min={0.1}
              onEndEdit={endEdit}
              onChange={(height) =>
                edit(
                  (current) =>
                    setProjectField(current, {
                      snapGrid: { width: current.table.snapGrid?.width ?? 10, height },
                    }),
                  "grid-height",
                )
              }
            />
          </Pair>
        )}
      </FieldGroup>
      <FieldGroup title="Rulebook">
        <LongTextField
          label="Rulebook text"
          value={project.rulebook.markdown}
          minRows={5}
          onEndEdit={endEdit}
          onChange={(rulebookText) =>
            edit((current) => setProjectField(current, { rulebookText }), "rulebook-text")
          }
        />
        <FieldLabel>Preview</FieldLabel>
        <Markdown markdown={project.rulebook.markdown} />
      </FieldGroup>
    </>
  );
}

export function ProjectInspector() {
  return (
    <>
      <ProjectBasicsInspector />
      <ProjectDetailsInspector />
    </>
  );
}
