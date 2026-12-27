import type { ReactNode } from "react";
import { List, Table, Text, Title } from "@mantine/core";
import styles from "./SidePanel.module.css";

function inline(text: string): ReactNode[] {
  const result: ReactNode[] = [];
  const pattern = /\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) result.push(text.slice(cursor, match.index));
    const content = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? "";
    if (match[1] !== undefined) {
      result.push(
        <strong key={key}>
          <em>{content}</em>
        </strong>,
      );
    } else if (match[2] !== undefined || match[3] !== undefined) {
      result.push(<strong key={key}>{content}</strong>);
    } else {
      result.push(<em key={key}>{content}</em>);
    }
    key += 1;
    cursor = pattern.lastIndex;
  }
  if (cursor < text.length) result.push(text.slice(cursor));
  return result;
}

function cells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const value = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return value.split("|").every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
}

function isTableStart(lines: readonly string[], index: number): boolean {
  return (
    index + 1 < lines.length && lines[index]!.includes("|") && isTableSeparator(lines[index + 1]!)
  );
}

function isHeading(line: string): boolean {
  return /^#{1,6}\s+/.test(line);
}

function isListItem(line: string): boolean {
  return /^\s*(?:[-+*]|\d+\.)\s+/.test(line);
}

function listItem(line: string): { ordered: boolean; text: string } {
  const match = line.match(/^\s*(?:([-+*])|(\d+)\.)\s+(.*)$/);
  return { ordered: match?.[2] !== undefined, text: match?.[3] ?? line };
}

function MarkdownBlocks({ markdown }: { markdown: string }) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let key = 0;
  while (index < lines.length) {
    const line = lines[index]!;
    if (line.trim().length === 0) {
      index += 1;
      continue;
    }
    if (isTableStart(lines, index)) {
      const headers = cells(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index]!.includes("|") && lines[index]!.trim() !== "") {
        rows.push(cells(lines[index]!));
        index += 1;
      }
      blocks.push(
        <Table key={key} className={styles.markdownTable} withRowBorders={true}>
          <Table.Thead>
            <Table.Tr>
              {headers.map((header, column) => (
                <Table.Th key={column}>{inline(header)}</Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row, rowIndex) => (
              <Table.Tr key={rowIndex}>
                {headers.map((_header, column) => (
                  <Table.Td key={column}>{inline(row[column] ?? "")}</Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>,
      );
      key += 1;
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading !== null) {
      const level = heading[1]!.length as 1 | 2 | 3 | 4 | 5 | 6;
      blocks.push(
        <Title key={key} order={level} className={styles.markdownHeading}>
          {inline(heading[2]!)}
        </Title>,
      );
      key += 1;
      index += 1;
      continue;
    }
    if (isListItem(line)) {
      const items: { ordered: boolean; text: string }[] = [];
      while (index < lines.length && isListItem(lines[index]!)) {
        items.push(listItem(lines[index]!));
        index += 1;
      }
      const ordered = items[0]?.ordered ?? false;
      blocks.push(
        <List key={key} type={ordered ? "ordered" : "unordered"} size="sm">
          {items.map((item, itemIndex) => (
            <List.Item key={itemIndex}>{inline(item.text)}</List.Item>
          ))}
        </List>,
      );
      key += 1;
      continue;
    }
    const paragraph: string[] = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index]!.trim() !== "" &&
      !isHeading(lines[index]!) &&
      !isListItem(lines[index]!) &&
      !isTableStart(lines, index)
    ) {
      paragraph.push(lines[index]!);
      index += 1;
    }
    blocks.push(
      <Text key={key} size="sm" className={styles.markdownParagraph}>
        {inline(paragraph.join(" "))}
      </Text>,
    );
    key += 1;
  }
  return <div className={styles.markdown}>{blocks}</div>;
}

export function Markdown({ markdown }: { markdown: string }) {
  return <MarkdownBlocks markdown={markdown} />;
}

export default Markdown;
