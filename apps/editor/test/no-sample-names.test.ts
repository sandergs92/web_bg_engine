// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { readdirSync, readFileSync } from "node:fs";
// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import path from "node:path";
// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import type { Project } from "@web-bg/engine";

import { samples } from "../src/samples/index.js";

const editorDirectory = fileURLToPath(new URL("../", import.meta.url));
const rootDirectory = path.resolve(editorDirectory, "../..");
const sourceDirectories = [
  path.join(editorDirectory, "src"),
  path.join(rootDirectory, "packages/engine/src"),
];

/** These words are part of the engine or the generic editor, not a sample's identity. */
const allowedWords: Readonly<Record<string, string>> = {
  board: "component type and board drawing",
  end: "game lifecycle event and phase vocabulary",
  game: "game lifecycle event vocabulary",
  hand: "zone type and hand tray",
  play: "Design or Play mode",
  stack: "zone type and pile drawing",
  supply: "supply limits and per-player supplies",
  turn: "turn event and phase vocabulary",
  value: "attribute and derived-value vocabulary",
};

function addIds(target: Set<string>, values: readonly { id: string }[]): void {
  for (const value of values) target.add(value.id);
}

function projectIds(project: Project): Set<string> {
  const ids = new Set<string>([project.id]);
  addIds(ids, project.componentDefinitions);
  addIds(ids, project.zoneDefinitions);
  addIds(ids, project.attributes);
  addIds(ids, project.seatAttributes ?? []);
  addIds(ids, project.derivedValues);
  addIds(ids, project.coreActions);
  addIds(ids, project.standingRules);
  addIds(ids, project.phases);
  addIds(ids, project.effectTemplates);
  addIds(ids, project.vocabulary);
  addIds(ids, project.rulebook.sources);
  addIds(ids, project.cardLayouts ?? []);
  addIds(ids, project.layouts);
  for (const piece of project.componentDefinitions) addIds(ids, piece.attributes);
  for (const layout of project.layouts) {
    addIds(ids, layout.zones);
    addIds(ids, layout.components);
    addIds(ids, layout.setupScript);
  }
  return ids;
}

function sourceFiles(directory: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (file === path.join(editorDirectory, "src/samples")) continue;
      result.push(...sourceFiles(file));
    } else if (/\.tsx?$/.test(entry.name)) {
      result.push(file);
    }
  }
  return result.sort();
}

function stringLiterals(file: string): { value: string; line: number }[] {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const result: { value: string; line: number }[] = [];
  function visit(node: ts.Node): void {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const position = source.getLineAndCharacterOfPosition(node.getStart());
      result.push({ value: node.text, line: position.line + 1 });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return result;
}

describe("sample independence", () => {
  it("keeps sample names and project IDs out of generic source", () => {
    const sampleData = samples.map((sample) => ({
      name: sample.name,
      id: sample.id,
      ids: projectIds(sample.load()),
    }));
    const problems: string[] = [];
    for (const directory of sourceDirectories) {
      for (const file of sourceFiles(directory)) {
        const relative = path.relative(rootDirectory, file);
        const text = readFileSync(file, "utf8");
        for (const sample of sampleData) {
          if (text.includes(sample.name) || text.includes(sample.id)) {
            problems.push(`${relative}: names ${sample.name} (${sample.id})`);
          }
          for (const literal of stringLiterals(file)) {
            if (!sample.ids.has(literal.value) || allowedWords[literal.value] !== undefined)
              continue;
            problems.push(`${relative}:${literal.line}: contains sample ID ${literal.value}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
