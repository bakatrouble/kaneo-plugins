export type MarkdownBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] }
  | { type: "code"; text: string }
  | { type: "quote"; text: string };

const HEADING = /^(#{1,6})\s+(.+)$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(.+)$/;
const QUOTE = /^>\s?(.*)$/;

export function parseMarkdownBlocks(
  input: string,
  maxBlocks = 200,
): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = input.split(/\r?\n/);
  let paragraph: string[] = [];
  let listItems: string[] = [];
  let quoteLines: string[] = [];
  let codeLines: string[] | null = null;

  const flushParagraph = () => {
    const text = paragraph.join(" ").trim();
    if (text) blocks.push({ type: "paragraph", text });
    paragraph = [];
  };
  const flushList = () => {
    if (listItems.length > 0) blocks.push({ type: "list", items: listItems });
    listItems = [];
  };
  const flushQuote = () => {
    const text = quoteLines.join(" ").trim();
    if (text) blocks.push({ type: "quote", text });
    quoteLines = [];
  };
  const flushText = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const line of lines) {
    if (blocks.length >= maxBlocks) break;

    if (codeLines) {
      if (line.trim().startsWith("```")) {
        blocks.push({ type: "code", text: codeLines.join("\n") });
        codeLines = null;
      } else {
        codeLines.push(line);
      }
      continue;
    }

    if (line.trim().startsWith("```")) {
      flushText();
      codeLines = [];
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushText();
      blocks.push({
        type: "heading",
        level: heading[1]!.length,
        text: heading[2]!.trim(),
      });
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item) {
      flushParagraph();
      flushQuote();
      listItems.push(item[1]!.trim());
      continue;
    }

    const quote = QUOTE.exec(line);
    if (quote) {
      flushParagraph();
      flushList();
      quoteLines.push(quote[1]!);
      continue;
    }

    if (line.trim() === "") {
      flushText();
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line.trim());
  }

  if (codeLines) {
    blocks.push({ type: "code", text: codeLines.join("\n") });
  }
  flushText();
  return blocks.slice(0, maxBlocks);
}
