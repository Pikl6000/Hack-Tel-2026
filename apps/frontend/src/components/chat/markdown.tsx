import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/**
 * Small, safe Markdown renderer for AI answers: paragraphs, headings, bullet and
 * numbered lists, **bold**, *italic*, `code` and [links](…). It builds React
 * elements (never HTML strings), and links are allowed only to app paths ("/…")
 * and http(s) URLs, so model output cannot inject markup or scripts.
 */

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let current = null as Block | null;
  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };
  for (const rawLine of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*)$/);
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (heading) {
      flush();
      blocks.push({ kind: "h", text: heading[1] });
    } else if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const text = (bullet ?? numbered)![1];
      if (current?.kind !== kind) {
        flush();
        current = { kind, items: [] };
      }
      (current as { items: string[] }).items.push(text);
    } else if (current && current.kind !== "p" && current.kind !== "h" && /^\s{2,}\S/.test(rawLine)) {
      // Indented continuation of a list item.
      const items = current.items;
      items[items.length - 1] += ` ${line.trim()}`;
    } else {
      if (current?.kind !== "p") {
        flush();
        current = { kind: "p", lines: [] };
      }
      (current as { lines: string[] }).lines.push(line.trim());
    }
  }
  flush();
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
// Prose links must remain inline; tf-link is a 44px-high standalone tap target.
const LINK_CLASS = "text-tf-accent-text font-semibold underline underline-offset-2 hover:no-underline";

function safeHref(href: string): string | null {
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  try {
    const url = new URL(href);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function inline(text: string, onNavigate?: () => void): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (!part) return null;
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__")))
      return <strong key={i}>{inline(part.slice(2, -2), onNavigate)}</strong>;
    if (part.startsWith("`") && part.endsWith("`"))
      return (
        <code key={i} className="rounded bg-tf-sunken px-1 py-0.5 text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      const href = safeHref(link[2]);
      if (!href) return <Fragment key={i}>{link[1]}</Fragment>;
      return href.startsWith("/") ? (
        <Link key={i} href={href} className={LINK_CLASS} onClick={onNavigate}>
          {link[1]}
        </Link>
      ) : (
        <a key={i} href={href} className={LINK_CLASS} target="_blank" rel="noopener noreferrer">
          {link[1]}
        </a>
      );
    }
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_")))
      return <em key={i}>{inline(part.slice(1, -1), onNavigate)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function Markdown({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
  return (
    <div className="space-y-2 wrap-anywhere">
      {parseBlocks(text).map((block, i) => {
        if (block.kind === "h")
          return (
            <p key={i} className="font-bold">
              {inline(block.text, onNavigate)}
            </p>
          );
        if (block.kind === "p")
          return (
            <p key={i}>
              {block.lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(line, onNavigate)}
                </Fragment>
              ))}
            </p>
          );
        const List = block.kind;
        return (
          <List key={i} className={List === "ul" ? "list-disc space-y-1 pl-5" : "list-decimal space-y-1 pl-5"}>
            {block.items.map((item, j) => (
              <li key={j}>{inline(item, onNavigate)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
