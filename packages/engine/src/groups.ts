import type { JsonValue } from "./types.js";

/** Compare JSON values with the same key-order-independent rule as `eq`. */
export function jsonEqual(left: JsonValue, right: JsonValue): boolean {
  if (left === right) return true;
  if (
    typeof left !== "object" || left === null ||
    typeof right !== "object" || right === null
  ) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((value, index) => jsonEqual(value, right[index]!));
  }
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length && leftKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(right, key) &&
    jsonEqual(left[key]!, right[key]!),
  );
}

/** A canonical key keeps JSON equality checks linear for groups and distinct. */
export function valueKey(value: JsonValue): string {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    return `[${value.map((item) => valueKey(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value);
    // Cells are by far the most frequent values; this is their canonical text.
    if (keys.length === 2 && typeof value.row === "number" && typeof value.column === "number") {
      return `{"column":${value.column},"row":${value.row}}`;
    }
    keys.sort();
    const entries = keys.map((key) =>
      `${JSON.stringify(key)}:${valueKey(value[key]!)}`,
    );
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value)!;
}

/**
 * Split values into connected components. Each neighbour list may mention only
 * one direction; unioning the edge makes the relationship symmetric.
 */
export function connectedGroups(
  values: readonly JsonValue[],
  neighbours: (value: JsonValue, index: number) => readonly JsonValue[],
): JsonValue[][] {
  const parents = values.map((_, index) => index);
  const sizes = values.map(() => 1);

  function find(index: number): number {
    let root = index;
    while (parents[root] !== root) root = parents[root]!;
    while (index !== root) {
      const parent = parents[index]!;
      parents[index] = root;
      index = parent;
    }
    return root;
  }

  function union(first: number, second: number): void {
    const firstRoot = find(first);
    const secondRoot = find(second);
    if (firstRoot === secondRoot) return;
    if (sizes[firstRoot]! < sizes[secondRoot]!) {
      parents[firstRoot] = secondRoot;
      sizes[secondRoot] = sizes[secondRoot]! + sizes[firstRoot]!;
      return;
    }
    parents[secondRoot] = firstRoot;
    sizes[firstRoot] = sizes[firstRoot]! + sizes[secondRoot]!;
  }

  const representatives = new Map<string, number>();
  for (let index = 0; index < values.length; index += 1) {
    const key = valueKey(values[index]!);
    if (!representatives.has(key)) representatives.set(key, index);
  }
  for (let index = 0; index < values.length; index += 1) {
    const adjacent = neighbours(values[index]!, index);
    for (const neighbour of adjacent) {
      const target = representatives.get(valueKey(neighbour));
      if (target === undefined) continue;
      union(index, target);
    }
  }

  const groupIndexes = new Map<number, number>();
  const groups: JsonValue[][] = [];
  for (let index = 0; index < values.length; index += 1) {
    const root = find(index);
    let groupIndex = groupIndexes.get(root);
    if (groupIndex === undefined) {
      groupIndex = groups.length;
      groupIndexes.set(root, groupIndex);
      groups.push([]);
    }
    groups[groupIndex]!.push(values[index]!);
  }
  return groups;
}
