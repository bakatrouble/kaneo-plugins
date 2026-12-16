import { describe, expect, test } from "bun:test";
import { parseMarkdownBlocks } from "./markdown.js";

describe("parseMarkdownBlocks", () => {
  test("parses headings, paragraphs, lists, quotes and code", () => {
    const blocks = parseMarkdownBlocks(
      [
        "# Title",
        "",
        "Intro paragraph",
        "continued line.",
        "",
        "- one",
        "- two",
        "",
        "> quoted text",
        "",
        "```ts",
        "const x = 1;",
        "```",
      ].join("\n"),
    );

    expect(blocks).toEqual([
      { type: "heading", level: 1, text: "Title" },
      { type: "paragraph", text: "Intro paragraph continued line." },
      { type: "list", items: ["one", "two"] },
      { type: "quote", text: "quoted text" },
      { type: "code", text: "const x = 1;" },
    ]);
  });

  test("unterminated fence still yields the code block", () => {
    expect(parseMarkdownBlocks("```\ncode")).toEqual([
      { type: "code", text: "code" },
    ]);
  });

  test("caps the number of blocks", () => {
    const input = Array.from({ length: 20 }, () => "# H\n").join("\n");
    expect(parseMarkdownBlocks(input, 5)).toHaveLength(5);
  });
});
