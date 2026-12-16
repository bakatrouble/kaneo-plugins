import type { ReactNode } from "react";
import { parseMarkdownBlocks } from "./markdown.js";

const INLINE =
  /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((https?:[^)\s]+)\))/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index;
    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith("`")) {
      parts.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("**")) {
      parts.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      parts.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else {
      const label = token.slice(1, token.indexOf("]"));
      const href = match[2]!;
      parts.push(
        <a key={key} href={href} target="_blank" rel="noreferrer">
          {label}
        </a>,
      );
    }
    lastIndex = start + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarkdownPreview({ text }: { text: string }) {
  const blocks = parseMarkdownBlocks(text);
  return (
    <div className="kop-preview">
      {blocks.map((block, blockIndex) => {
        const key = `block-${blockIndex}`;
        switch (block.type) {
          case "heading": {
            const level = Math.min(block.level, 6);
            const className = `kop-preview-heading kop-preview-h${level}`;
            const content = renderInline(block.text, key);
            if (level === 1)
              return (
                <h4 key={key} className={className}>
                  {content}
                </h4>
              );
            if (level === 2)
              return (
                <h5 key={key} className={className}>
                  {content}
                </h5>
              );
            return (
              <h6 key={key} className={className}>
                {content}
              </h6>
            );
          }
          case "list":
            return (
              <ul key={key} className="kop-preview-list">
                {block.items.map((item, itemIndex) => (
                  <li key={`${key}-${itemIndex}`}>
                    {renderInline(item, `${key}-${itemIndex}`)}
                  </li>
                ))}
              </ul>
            );
          case "code":
            return (
              <pre key={key} className="kop-preview-code">
                {block.text}
              </pre>
            );
          case "quote":
            return (
              <blockquote key={key} className="kop-preview-quote">
                {renderInline(block.text, key)}
              </blockquote>
            );
          default:
            return <p key={key}>{renderInline(block.text, key)}</p>;
        }
      })}
    </div>
  );
}
