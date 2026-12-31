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
  "automatic-back": "Design's generated back-face ID",
  board: "component type and board drawing",
  box: "generic container zone ID",
  dice: "generic dice zone ID",
  end: "game lifecycle event and phase vocabulary",
  game: "game lifecycle event vocabulary",
  hand: "zone type and hand tray",
  hex: "six-sided grid geometry",
  placed: "placed-piece selection",
  play: "Design or Play mode",
  roll: "generic roll action and effect ID",
  symbol: "generic symbol attribute ID",
  total: "generic named-value ID",
  win: "generic game-result ID",
  stack: "zone type and pile drawing",
  supply: "supply limits and per-player supplies",
  turn: "turn event and phase vocabulary",
  value: "attribute and derived-value vocabulary",
  "table-layout": "ID of the first layout of every new project",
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
  for (const sheet of project.sheets ?? []) {
    addIds(ids, [sheet]);
    addIds(ids, sheet.rows);
  }
  for (const layout of project.layouts) {
    addIds(ids, layout.zones);
    addIds(ids, layout.components);
    addIds(ids, layout.setupScript);
  }
  return ids;
}

export function sourceFiles(directory: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (file === path.join(editorDirectory, "src/samples")) continue;
      result.push(...sourceFiles(file));
    } else {
      result.push(file);
    }
  }
  return result.sort();
}

function textFile(file: string): string | null {
  const data = readFileSync(file);
  if (data.includes(0)) return null;
  return data.toString("utf8");
}

function quotedLiterals(text: string): { value: string; line: number }[] {
  const result: { value: string; line: number }[] = [];
  const pattern = /"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)'/g;
  for (const match of text.matchAll(pattern)) {
    const raw = match[1] ?? match[2] ?? "";
    result.push({
      value: raw.replace(/\\(["'\\])/g, "$1"),
      line: text.slice(0, match.index).split("\n").length,
    });
  }
  return result;
}

function containsSampleName(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "u").test(text);
}

export function stringLiterals(file: string, text: string): { value: string; line: number }[] {
  if (!/\.tsx?$/.test(file)) {
    const result = quotedLiterals(text);
    if (!/\.html?$/.test(file)) return result;
    const withoutTags = text.replace(/<[^>]*>/g, "\n");
    for (const [index, segment] of withoutTags.split("\n").entries()) {
      const value = segment.trim();
      if (value.length > 0) result.push({ value, line: index + 1 });
    }
    return result;
  }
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
  it("reads CSS, JSON and HTML text as well as TypeScript", () => {
    const files = sourceFiles(path.join(editorDirectory, "src"));
    expect(files.some((file) => file.endsWith(".css"))).toBe(true);
    for (const [file, text] of [
      ["style.css", '.example::after { content: "regicide"; }'],
      ["project.json", '{"id":"regicide"}'],
      ["page.html", "<div>regicide</div>"],
    ] as const) {
      expect(stringLiterals(file, text).some((literal) => literal.value === "regicide")).toBe(true);
    }
  });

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
        const text = textFile(file);
        if (text === null) continue;
        for (const sample of sampleData) {
          if (
            containsSampleName(text, sample.name) ||
            (allowedWords[sample.id] === undefined && text.includes(sample.id))
          ) {
            problems.push(`${relative}: names ${sample.name} (${sample.id})`);
          }
          for (const literal of stringLiterals(file, text)) {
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
