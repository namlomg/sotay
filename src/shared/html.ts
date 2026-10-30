const ALLOWED_TAGS = new Set([
  "p",
  "div",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "strike",
  "del",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "h1",
  "h2",
  "h3",
  "hr",
  "a",
  "font",
  "sub",
  "sup",
]);

const DROP_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "template",
  "svg",
  "math",
  "noscript",
  "frame",
  "frameset",
  "applet",
  "head",
  "title",
  "video",
  "audio",
  "canvas",
]);

const DROP_EMPTY_TAGS = new Set([
  "img",
  "input",
  "button",
  "select",
  "textarea",
  "option",
  "link",
  "meta",
  "base",
  "source",
  "track",
  "area",
  "map",
  "form",
]);

const VOID_TAGS = new Set(["br", "hr"]);
export const MAX_BODY_HTML = 120_000;
const MAX_BODY_TEXT = 20_000;

type ParsedTag = {
  name: string;
  closing: boolean;
  attributes: Map<string, string>;
  end: number;
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const named: Record<string, string> = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      nbsp: " ",
    };
    if (entity[0] === "#") {
      const numeric = entity[1]?.toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(numeric) && numeric > 0 && numeric <= 0x10ffff) {
        try {
          return String.fromCodePoint(numeric);
        } catch {
          return match;
        }
      }
      return match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function escapeText(value: string): string {
  return value.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAll(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function safeHref(raw: string | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!/^(https?:\/\/|mailto:|tel:)/i.test(value)) return null;
  return value;
}

function parseAttributes(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const pattern = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    const name = match[1]!.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attributes.set(name, decodeEntities(value));
  }
  return attributes;
}

function parseTagAt(html: string, start: number): ParsedTag | null {
  let index = start + 1;
  let closing = false;
  if (html[index] === "/") {
    closing = true;
    index += 1;
  }
  while (index < html.length && /\s/.test(html[index]!)) index += 1;

  const nameMatch = /^[a-zA-Z][a-zA-Z0-9:-]*/.exec(html.slice(index));
  if (!nameMatch) return null;
  const name = nameMatch[0].toLowerCase();
  index += nameMatch[0].length;

  let quote = "";
  let end = index;
  while (end < html.length) {
    const char = html[end]!;
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      break;
    }
    end += 1;
  }
  if (end >= html.length) return null;

  return {
    name,
    closing,
    attributes: closing ? new Map() : parseAttributes(html.slice(index, end)),
    end: end + 1,
  };
}

function findDropEnd(html: string, from: number, name: string): number {
  const pattern = new RegExp(`</\\s*${name}\\s*>`, "i");
  const rest = html.slice(from);
  const match = pattern.exec(rest);
  return match ? from + match.index + match[0].length : html.length;
}

function renderOpenTag(name: string, attributes: Map<string, string>): string | null {
  if (name === "a") {
    const href = safeHref(attributes.get("href"));
    if (!href) return null;
    return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`;
  }

  if (name === "font") {
    const size = attributes.get("size") ?? "";
    if (!/^[1-7]$/.test(size)) return null;
    return `<font size="${size}">`;
  }

  if (name === "ul" && (attributes.get("class") ?? "").split(/\s+/).includes("checklist")) {
    return `<ul class="checklist">`;
  }

  if (name === "li") {
    const check = attributes.get("data-check");
    return check === "true" || check === "false" ? `<li data-check="${check}">` : `<li>`;
  }

  return `<${name}>`;
}

export function sanitizeHtml(input: string): string {
  const html = String(input ?? "")
    .replace(/\u0000/g, "")
    .slice(0, MAX_BODY_HTML);

  if (!html.trim()) return "";

  const output: string[] = [];
  const stack: string[] = [];
  let index = 0;

  while (index < html.length) {
    const nextTag = html.indexOf("<", index);
    if (nextTag === -1) {
      output.push(escapeText(html.slice(index)));
      break;
    }
    if (nextTag > index) output.push(escapeText(html.slice(index, nextTag)));
    index = nextTag;

    if (html.startsWith("<!--", index)) {
      const close = html.indexOf("-->", index + 4);
      index = close === -1 ? html.length : close + 3;
      continue;
    }

    if (html.startsWith("<![CDATA[", index)) {
      const close = html.indexOf("]]>", index + 9);
      index = close === -1 ? html.length : close + 3;
      continue;
    }

    if (html.startsWith("<!", index) || html.startsWith("<?", index)) {
      const close = html.indexOf(">", index);
      index = close === -1 ? html.length : close + 1;
      continue;
    }

    const tag = parseTagAt(html, index);
    if (!tag) {
      output.push("&lt;");
      index += 1;
      continue;
    }
    index = tag.end;

    if (tag.closing) {
      const openIndex = stack.lastIndexOf(tag.name);
      if (openIndex === -1) continue;
      while (stack.length > openIndex) {
        output.push(`</${stack.pop()}>`);
      }
      continue;
    }

    if (DROP_CONTENT_TAGS.has(tag.name)) {
      index = findDropEnd(html, index, tag.name);
      continue;
    }

    if (DROP_EMPTY_TAGS.has(tag.name)) continue;
    if (!ALLOWED_TAGS.has(tag.name)) continue;

    if (VOID_TAGS.has(tag.name)) {
      output.push(`<${tag.name}>`);
      continue;
    }

    const openTag = renderOpenTag(tag.name, tag.attributes);
    if (!openTag) continue;
    output.push(openTag);
    stack.push(tag.name);
  }

  while (stack.length > 0) output.push(`</${stack.pop()}>`);
  return output.join("").trim();
}

export function plainTextToHtml(input: string): string {
  const text = String(input ?? "").replace(/\r\n?/g, "\n");
  if (!text) return "";
  return text
    .split("\n")
    .map((line) => (line ? `<p>${escapeAll(line)}</p>` : "<p><br></p>"))
    .join("");
}

export function htmlToText(html: string): string {
  const spaced = String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|blockquote|pre|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "")
    .replace(/<[^>]*>/g, " ");
  return decodeEntities(spaced)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/(^|\n)[ \t]+/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_BODY_TEXT);
}

export function htmlToMarkdown(html: string): string {
  let text = String(html ?? "");
  text = text.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_match, inner: string) => `\n\`\`\`\n${htmlToText(inner)}\n\`\`\`\n`);
  text = text.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n");
  text = text.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n");
  text = text.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n");
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n");
  text = text.replace(/<\/?(?:ul|ol)[^>]*>/gi, "\n");
  text = text.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_match, inner: string) => `\n> ${htmlToText(inner).replace(/\n/g, "\n> ")}\n`);
  text = text.replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, "**$2**");
  text = text.replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, "*$2*");
  text = text.replace(/<(s|strike|del)>([\s\S]*?)<\/\1>/gi, "~~$2~~");
  text = text.replace(/<code>([\s\S]*?)<\/code>/gi, "`$1`");
  text = text.replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/(p|div)>/gi, "\n\n");
  text = text.replace(/<(?:u|font)[^>]*>/gi, "");
  text = text.replace(/<\/(?:u|font)>/gi, "");
  text = text.replace(/<[^>]+>/g, "");
  return decodeEntities(text)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
