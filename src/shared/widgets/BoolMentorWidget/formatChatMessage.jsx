import React, { useCallback, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Lightweight Markdown renderer for BoolMentor replies.
 *
 * Supports what the tutor is prompted to produce: paragraphs, ### headings,
 * bullet / numbered lists (nested by indentation), GitHub-style tables (truth
 * tables), fenced code blocks (assembly, Verilog), blockquotes, rules, and
 * inline **bold**, *italic* and `code`. Everything is built as React nodes —
 * never raw HTML — so model output can't inject markup.
 *
 * It is tolerant of half-finished input, since replies are rendered while
 * they stream in: an unclosed code fence renders as code, and a table header
 * becomes a table once its separator row arrives.
 */

export const CopyButton = React.memo(function CopyButton({ text, label = "Copy", className = "" }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard unavailable (insecure context or permission denied).
    }
  }, [text]);

  const title = copied ? "Copied" : label;
  return (
    <button
      type="button"
      className={`bool-mentor-copy-btn${className ? ` ${className}` : ""}`}
      onClick={handleCopy}
      aria-label={title}
      title={title}
    >
      {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
    </button>
  );
});
CopyButton.displayName = "CopyButton";

// ── Block parsing ───────────────────────────────────────────────────────────

const FENCE_OPEN_RE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/;
const BULLET_RE = /^(\s*)[-*+•]\s+(.*)$/;
const ORDERED_RE = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const RULE_RE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;

function indentOf(line) {
  return line.length - line.trimStart().length;
}

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);

  const cells = [];
  let cell = "";
  for (let i = 0; i < row.length; i += 1) {
    if (row[i] === "\\" && row[i + 1] === "|") {
      cell += "|";
      i += 1;
    } else if (row[i] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += row[i];
    }
  }
  cells.push(cell.trim());
  return cells;
}

function isTableSeparator(line) {
  if (!line || !line.includes("|") || !line.includes("-")) return false;
  return splitRow(line).every((cell) => /^:?-+:?$/.test(cell));
}

function isTableStart(lines, i) {
  return lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]);
}

function matchListItem(line, ordered) {
  if (ordered) {
    const m = line.match(ORDERED_RE);
    return m ? { content: m[3], number: Number.parseInt(m[2], 10) } : null;
  }
  const m = line.match(BULLET_RE);
  return m ? { content: m[2] } : null;
}

function startsBlock(lines, i) {
  const line = lines[i];
  return (
    FENCE_OPEN_RE.test(line) ||
    HEADING_RE.test(line) ||
    RULE_RE.test(line) ||
    BULLET_RE.test(line) ||
    ORDERED_RE.test(line) ||
    QUOTE_RE.test(line) ||
    isTableStart(lines, i)
  );
}

function dedent(lines) {
  const indents = lines.filter((l) => l.trim()).map(indentOf);
  const min = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(Math.min(min, indentOf(l))));
}

function parseList(lines, start, ordered) {
  const baseIndent = indentOf(lines[start]);
  const first = matchListItem(lines[start], ordered);
  const items = [];
  let i = start;

  while (i < lines.length) {
    const line = lines[i];
    const item = matchListItem(line, ordered);

    if (item && indentOf(line) <= baseIndent + 1) {
      items.push({ first: item.content, rest: [] });
      i += 1;
    } else if (line.trim() && indentOf(line) > baseIndent) {
      items[items.length - 1].rest.push(line); // nested list / continuation / code
      i += 1;
    } else if (!line.trim()) {
      // A blank line stays inside the item only if indented content follows.
      let next = i + 1;
      while (next < lines.length && !lines[next].trim()) next += 1;
      if (next < lines.length && indentOf(lines[next]) > baseIndent && !matchListItem(lines[next], ordered)) {
        items[items.length - 1].rest.push("");
        i += 1;
      } else {
        break;
      }
    } else {
      break;
    }
  }

  return {
    block: {
      type: "list",
      ordered,
      start: ordered ? first.number : undefined,
      items: items.map((it) => [it.first, ...dedent(it.rest)].join("\n")),
    },
    next: i,
  };
}

export function parseBlocks(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = line.match(FENCE_OPEN_RE);
    if (fence) {
      const marker = fence[1].charAt(0);
      const body = [];
      i += 1;
      while (i < lines.length) {
        const closing = lines[i].trim();
        if (closing.length >= 3 && closing.split("").every((c) => c === marker)) break;
        body.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence (absent while the reply is still streaming)
      blocks.push({ type: "code", lang: fence[2], text: dedent(body).join("\n") });
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      i += 1;
      continue;
    }

    if (RULE_RE.test(line)) {
      blocks.push({ type: "rule" });
      i += 1;
      continue;
    }

    if (isTableStart(lines, i)) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]).map((cell) => {
        if (cell.startsWith(":") && cell.endsWith(":")) return "center";
        if (cell.endsWith(":")) return "right";
        return null;
      });
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", header, align, rows });
      continue;
    }

    const isOrdered = ORDERED_RE.test(line);
    if (isOrdered || BULLET_RE.test(line)) {
      const { block, next } = parseList(lines, i, isOrdered);
      blocks.push(block);
      i = next;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const body = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) {
        body.push(lines[i].match(QUOTE_RE)[1]);
        i += 1;
      }
      blocks.push({ type: "quote", text: body.join("\n") });
      continue;
    }

    const paragraph = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) {
      paragraph.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: "paragraph", lines: paragraph.map((l) => l.trim()) });
  }

  return blocks;
}

// ── Inline rendering ────────────────────────────────────────────────────────

// `code` | **bold** | *italic*. Italic needs a non-word character (or start)
// before the opening * so Boolean products like A*B*C stay literal.
const INLINE_SOURCE =
  "`([^`\\n]+)`" +
  "|\\*\\*(?=\\S)([^\\n]*?\\S)\\*\\*" +
  "|(^|[^\\w*\\\\])\\*([^\\s*](?:[^*\\n]*?[^\\s*])?)\\*(?![\\w*])";

export function renderInline(text) {
  const source = String(text || "");
  const pattern = new RegExp(INLINE_SOURCE, "g");
  const nodes = [];
  let last = 0;
  let key = 0;
  let match;

  while ((match = pattern.exec(source)) !== null) {
    const [, code, bold, prefix, italic] = match;
    if (code !== undefined) {
      nodes.push(source.slice(last, match.index));
      nodes.push(
        <code key={key++} className="bool-mentor-inline-code">
          {code}
        </code>,
      );
    } else if (bold !== undefined) {
      nodes.push(source.slice(last, match.index));
      nodes.push(<strong key={key++}>{renderInline(bold)}</strong>);
    } else {
      nodes.push(source.slice(last, match.index + prefix.length));
      nodes.push(<em key={key++}>{renderInline(italic)}</em>);
    }
    last = pattern.lastIndex;
  }

  nodes.push(source.slice(last));
  return nodes.filter((node) => node !== "");
}

// ── Block rendering ─────────────────────────────────────────────────────────

function CodeBlock({ lang, code }) {
  return (
    <div className="bool-mentor-md__code">
      <div className="bool-mentor-md__code-head">
        <span>{lang || "code"}</span>
        <CopyButton text={code} label="Copy code" />
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderBlocks(blocks) {
  return blocks.map((block, index) => {
    switch (block.type) {
      case "code":
        return <CodeBlock key={index} lang={block.lang} code={block.text} />;

      case "heading": {
        const Tag = block.level <= 1 ? "h4" : block.level === 2 ? "h5" : "h6";
        return (
          <Tag key={index} className="bool-mentor-md__heading">
            {renderInline(block.text)}
          </Tag>
        );
      }

      case "rule":
        return <hr key={index} className="bool-mentor-md__rule" />;

      case "table":
        return (
          <div key={index} className="bool-mentor-md__table-wrap">
            <table className="bool-mentor-md__table">
              <thead>
                <tr>
                  {block.header.map((cell, col) => (
                    <th key={col} style={block.align[col] ? { textAlign: block.align[col] } : undefined}>
                      {renderInline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>
                    {block.header.map((_, col) => (
                      <td key={col} style={block.align[col] ? { textAlign: block.align[col] } : undefined}>
                        {renderInline(row[col] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "list": {
        const ListTag = block.ordered ? "ol" : "ul";
        return (
          <ListTag
            key={index}
            className="bool-mentor-md__list"
            start={block.ordered && block.start !== 1 ? block.start : undefined}
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{renderBlocks(parseBlocks(item))}</li>
            ))}
          </ListTag>
        );
      }

      case "quote":
        return (
          <blockquote key={index} className="bool-mentor-md__quote">
            {renderBlocks(parseBlocks(block.text))}
          </blockquote>
        );

      default:
        return (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <React.Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                {renderInline(line)}
              </React.Fragment>
            ))}
          </p>
        );
    }
  });
}

export function renderChatMessage(text) {
  if (!text) return null;
  return <div className="bool-mentor-md">{renderBlocks(parseBlocks(text))}</div>;
}
