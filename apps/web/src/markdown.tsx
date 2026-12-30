import type { ReactNode } from "react";

type Block = {
  kind: "paragraph" | "heading" | "bullets" | "numbers";
  lines: string[];
  start: number;
};

const heading = /^#{1,6}\s+(.*)$/;
const bullet = /^\s*[-*•]\s+(.*)$/;
const numbered = /^\s*(\d+)[.)]\s+(.*)$/;

function parseBlocks(text: string) {
  const blocks: Block[] = [];
  let open: Block | undefined;

  function add(kind: Block["kind"], line: string, start = 1) {
    if (open?.kind === kind && kind !== "heading") {
      open.lines.push(line);
      return;
    }
    open = { kind, lines: [line], start };
    blocks.push(open);
  }

  for (const line of text.split(/\r?\n/)) {
    const headingText = heading.exec(line)?.[1];
    const bulletText = bullet.exec(line)?.[1];
    const number = numbered.exec(line);
    if (!line.trim()) open = undefined;
    else if (headingText) add("heading", headingText);
    else if (bulletText) add("bullets", bulletText);
    else if (number) add("numbers", number[2] ?? "", Number(number[1]));
    else add("paragraph", line);
  }
  return blocks;
}

function inline(text: string): ReactNode[] {
  return text
    .split(/\*\*(\S(?:.*?\S)?)\*\*/s)
    .map((part, index) =>
      index % 2 ? <strong key={index}>{part}</strong> : part,
    );
}

export function Markdown({ text }: { text: string }) {
  return parseBlocks(text).map((block, index) => {
    if (block.kind === "paragraph")
      return <p key={index}>{inline(block.lines.join("\n"))}</p>;
    if (block.kind === "heading")
      return (
        <p key={index}>
          <strong>{block.lines[0]}</strong>
        </p>
      );
    const items = block.lines.map((line, item) => (
      <li key={item}>{inline(line)}</li>
    ));
    return block.kind === "bullets" ? (
      <ul key={index}>{items}</ul>
    ) : (
      <ol key={index} start={block.start}>
        {items}
      </ol>
    );
  });
}
