import type { Project, ZoneDefinition } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ZoneEditor, shapeForKind, validatePolygonText } from "../src/ZoneEditor.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { updateZoneDefinition } from "../src/zoneEdits.js";
function zone(project: Project, id = "stack"): ZoneDefinition {
  const value = project.zoneDefinitions.find((candidate) => candidate.id === id);
  if (value === undefined) throw new Error(`Missing zone ${id}`);
  return value;
}
function render(project: Project, zoneId = "stack"): string {
  return renderToStaticMarkup(
    <ZoneEditor project={project} zoneId={zoneId} seats={createDefaultSeats()} onChange={() => undefined} />,
  );
}
describe("shapeForKind", () => {
  it("returns fresh rectangle and triangle defaults without shared nested references", () => {
    const rectangle = shapeForKind("rectangle");
    expect(rectangle).toEqual({ kind: "rectangle", x: 0, y: 0, width: 10, height: 10 });
    expect(shapeForKind("rectangle")).not.toBe(rectangle);
    const first = shapeForKind("polygon");
    const second = shapeForKind("polygon");
    expect(first).toEqual({ kind: "polygon", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }] });
    expect(second).not.toBe(first);
    if (first.kind !== "polygon" || second.kind !== "polygon") throw new Error("Expected polygons");
    expect(second.points).not.toBe(first.points);
    expect(second.points[0]).not.toBe(first.points[0]);
    first.points[0]!.x = 99;
    expect(second.points[0]).toEqual({ x: 0, y: 0 });
  });
});
describe("validatePolygonText", () => {
  it("validates polygon JSON, points, and minimum point count", () => {
    expect(validatePolygonText('[{"x":0,"y":0},{"x":10,"y":0},{"x":0,"y":10}]')).toBeNull();
    expect(validatePolygonText('[{"x":-1.5,"y":2.25},{"x":10,"y":0},{"x":0,"y":10}]')).toBeNull();
    expect(validatePolygonText("{bad")).toMatch(/JSON/);
    expect(validatePolygonText("[null]")).toMatch(/point/);
    expect(validatePolygonText('[{"x":0,"y":0},{"x":1,"y":1}]')).toMatch(/three points/);
  });
});
describe("ZoneEditor", () => {
  it("server-renders current fields, geometry, adjacency, and real actions", () => {
    const project = createDefaultProject();
    const html = render(project, "board-pool");
    for (const value of ["board-pool", "pool", "public", "board", "rectangle", "100", "board-pool-pool", "Add adjacency", "Apply", "Reset", "Changing shape replaces geometry with a 10×10 rectangle or three-point triangle."]) {
      expect(html).toContain(value);
    }
    for (const type of ["stack", "pool", "grid", "row", "track", "hand"]) expect(html).toContain(`value="${type}"`);
    expect(html).toContain('name="host.componentId"');
    expect(html).toContain('data-geometry-draft="blur"');
    expect(html).toMatch(/<input(?=[^>]*name="adjacency[.]0[.]id")(?=[^>]*readOnly)[^>]*>/);
    expect(html).toMatch(/<input(?=[^>]*name="adjacency[.]0[.]derivedValueId")(?=[^>]*disabled)[^>]*>/);
    expect(render(project, "hand")).toContain("owner-only");
    const polygonProject = createDefaultProject();
    zone(polygonProject).shape = { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 }] };
    const polygonHtml = render(polygonProject);
    expect(polygonHtml).toContain("Polygon points (mm)");
    expect(polygonHtml).toContain("<textarea");
    expect(polygonHtml).toContain("20");
  });
  it("shows alerts for missing and ambiguous targets", () => {
    const project = createDefaultProject();
    expect(render(project, "missing")).toMatch(/role="alert".*exactly one/);
    project.zoneDefinitions.push(structuredClone(zone(project)));
    expect(render(project)).toMatch(/role="alert".*exactly one/);
  });
});
describe("zone editor model integration", () => {
  it("applies valid polygon edits without retaining input data", () => {
    const project = createDefaultProject();
    const before = structuredClone(project);
    const input = structuredClone(zone(project));
    const points = [{ x: -1.5, y: 2 }, { x: 20, y: 0 }, { x: 10, y: 20 }];
    input.shape = { kind: "polygon", points };
    const updated = updateZoneDefinition(project, input.id, input, createDefaultSeats());
    expect(zone(updated)).toEqual(input);
    expect(project).toEqual(before);
    points[0]!.x = 99;
    expect(zone(updated).shape).toEqual({ kind: "polygon", points: [{ x: -1.5, y: 2 }, { x: 20, y: 0 }, { x: 10, y: 20 }] });
  });
  it("rejects invalid references and geometry without mutating either input", () => {
    const project = createDefaultProject();
    const base = zone(project, "pool");
    const invalid: ZoneDefinition[] = [
      { ...base, shape: { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] } },
      { ...base, adjacency: [{ ...base.adjacency[0]!, targetZoneId: "missing" }] },
    ];
    for (const candidate of invalid) {
      const projectBefore = structuredClone(project);
      const draft = structuredClone(candidate);
      const draftBefore = structuredClone(draft);
      expect(() => updateZoneDefinition(project, "pool", draft, createDefaultSeats())).toThrow();
      expect(project).toEqual(projectBefore);
      expect(draft).toEqual(draftBefore);
    }
  });
});
