import { sanitizeRichText } from "@/lib/domain/sanitize";
import { parseVideoUrl } from "@/lib/domain/video";

/**
 * Markdown ↔ HTML de l'éditeur, pour les agents IA.
 *
 * Les agents lisent les textes (description, devlog) en Markdown et les réécrivent en Markdown :
 * la conversion aller-retour doit garder tout ce que l'éditeur sait faire (titres, listes, citations,
 * code, liens dont les documents joints, images, tableaux, vidéos YouTube/Vimeo). Le HTML produit
 * passe ensuite par sanitizeRichText comme tout contenu riche.
 *
 * Conventions propres à Sparkly :
 * - une vidéo est l'adresse YouTube ou Vimeo seule sur sa ligne ;
 * - un tableau sans ligne d'en-tête a une première ligne vide (| | |).
 */

// ---------------------------------------------------------------------------
// Markdown → HTML
// ---------------------------------------------------------------------------

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Caractères qu'un \ rend littéraux. */
const ESCAPABLE = /\\([\\`*_[\]~|#>+\-.!()])/g;

function inline(text: string): string {
  // Le code, les caractères échappés et les liens sont mis de côté pour que la mise en forme
  // ne touche ni leur contenu ni leurs adresses.
  const slots: string[] = [];
  const keep = (html: string) => `\u0000${slots.push(html) - 1}\u0000`;
  const format = (s: string) =>
    s
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
      .replace(/(^|[^\w_])_([^_\s][^_]*)_(?!\w)/g, "$1<em>$2</em>")
      .replace(/~~([^~]+)~~/g, "<s>$1</s>");

  let out = text
    .replace(/`([^`]+)`/g, (_, code: string) => keep(`<code>${escape(code)}</code>`))
    .replace(ESCAPABLE, (_, char: string) => keep(escape(char)));
  out = escape(out)
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_, alt: string, src: string) => keep(`<img src="${src}" alt="${alt}">`))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, href: string) => keep(`<a href="${href}">${format(label)}</a>`));
  out = format(out);
  // Les morceaux mis de côté peuvent en contenir d'autres (un lien en gras, du code dans un lien…).
  while (/\u0000\d+\u0000/.test(out)) out = out.replace(/\u0000(\d+)\u0000/g, (_, i: string) => slots[Number(i)]);
  return out;
}

/** Cellules d'une ligne de tableau : | a | b | → ["a", "b"] (\| reste dans la cellule). */
function tableCells(line: string): string[] {
  const body = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  return body.split(/(?<!\\)\|/).map((cell) => cell.trim());
}

const isTableSeparator = (cells: string[]) => cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));

export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  let paragraph: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  let quote: string[] = [];
  let table: string[] = [];
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) html.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) html.push(`<${list.tag}>${list.items.map((i) => `<li><p>${inline(i)}</p></li>`).join("")}</${list.tag}>`);
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) html.push(`<blockquote><p>${quote.map(inline).join("<br>")}</p></blockquote>`);
    quote = [];
  };
  const flushTable = () => {
    const source = table;
    const rows = source.map(tableCells);
    table = [];
    if (rows.length < 2 || !isTableSeparator(rows[1])) {
      // Pas un tableau (pas de ligne |---|) : des lignes de texte ordinaires.
      if (rows.length) html.push(`<p>${source.map((l) => inline(l.trim())).join("<br>")}</p>`);
      return;
    }
    const [header, , ...body] = rows;
    const width = header.length;
    const row = (cells: string[], tag: "th" | "td") =>
      `<tr>${Array.from({ length: width }, (_, i) => `<${tag}><p>${inline(cells[i] ?? "")}</p></${tag}>`).join("")}</tr>`;
    const head = header.some((cell) => cell !== "") ? [row(header, "th")] : [];
    html.push(`<table><tbody>${[...head, ...body.map((cells) => row(cells, "td"))].join("")}</tbody></table>`);
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
    flushTable();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();

    if (code) {
      if (/^\s*```/.test(line)) {
        html.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
        code = null;
      } else {
        code.push(raw);
      }
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const quoted = /^>\s?(.*)$/.exec(line);
    const video = /^<?(https?:\/\/\S+?)>?$/.exec(line.trim());
    const embed = video ? parseVideoUrl(video[1]) : null;
    const image = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/.exec(line.trim());

    if (line.trim().startsWith("|")) {
      flushParagraph();
      flushList();
      flushQuote();
      table.push(line);
      continue;
    }
    flushTable();

    if (line.trim() === "") {
      flushAll();
    } else if (/^\s*```/.test(line)) {
      flushAll();
      code = [];
    } else if (heading) {
      flushAll();
      // Le titre de l'actualité est déjà un h1 : # et ## deviennent h2, le reste h3.
      const level = heading[1].length <= 2 ? 2 : 3;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushAll();
      html.push("<hr>");
    } else if (embed) {
      flushAll();
      html.push(`<iframe src="${escape(embed.embedUrl)}"></iframe>`);
    } else if (image) {
      flushAll();
      html.push(`<img src="${escape(image[2])}" alt="${escape(image[1])}">`);
    } else if (bullet || numbered) {
      flushParagraph();
      flushQuote();
      const tag = bullet ? "ul" : "ol";
      // (TypeScript ne voit pas que flushList, une fermeture, remet `list` à null.)
      let current = list as { tag: "ul" | "ol"; items: string[] } | null;
      if (current?.tag !== tag) {
        flushList();
        current = list = { tag, items: [] };
      }
      current.items.push((bullet ?? numbered)![1]);
    } else if (quoted) {
      flushParagraph();
      flushList();
      quote.push(quoted[1]);
    } else {
      flushList();
      flushQuote();
      paragraph.push(line.trim());
    }
  }
  if (code) html.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
  flushAll();
  return html.join("");
}

// ---------------------------------------------------------------------------
// HTML → Markdown
// ---------------------------------------------------------------------------

interface Element {
  tag: string;
  attrs: Record<string, string>;
  children: Child[];
}
type Child = Element | string;

const VOID_TAGS = new Set(["br", "hr", "img"]);

const decode = (text: string) =>
  text
    .replace(/&nbsp;/g, "\u00a0")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** Arbre du HTML, qui sort de sanitizeRichText : bien formé, attributs entre guillemets doubles. */
function parse(html: string): Element {
  const root: Element = { tag: "root", attrs: {}, children: [] };
  const stack = [root];
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+)/gi)) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) {
      top.children.push(decode(m[4]));
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1]) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of m[3].matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) attrs[a[1].toLowerCase()] = decode(a[2] ?? "");
    const element: Element = { tag, attrs, children: [] };
    top.children.push(element);
    if (!VOID_TAGS.has(tag)) stack.push(element);
  }
  return root;
}

const textOf = (node: Child): string => (typeof node === "string" ? node : node.children.map(textOf).join(""));

/** Échappe ce que markdownToHtml prendrait pour de la mise en forme. */
const escapeText = (text: string) => text.replace(/[\\`*[\]~|]/g, "\\$&").replace(/(?<!\w)_|_(?!\w)/g, "\\_");

/** Adresse sûre entre parenthèses Markdown. */
const escapeUrl = (url: string) => url.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");

function inlineMarkdown(nodes: Child[]): string {
  return nodes
    .map((node) => {
      if (typeof node === "string") return escapeText(node.replace(/[ \t\n\r]+/g, " "));
      const inner = () => inlineMarkdown(node.children);
      const wrap = (mark: string) => {
        const content = inner();
        // Les espaces restent hors des marques (« ** gras** » ne serait plus du gras).
        const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(content)!;
        return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : content;
      };
      switch (node.tag) {
        case "strong":
        case "b":
          return wrap("**");
        case "em":
        case "i":
          return wrap("*");
        case "s":
          return wrap("~~");
        case "code":
          return `\`${textOf(node).replace(/`/g, "'")}\``;
        case "a": {
          const href = node.attrs.href ?? "";
          const label = inner().trim();
          return href ? `[${label || escapeText(href)}](${escapeUrl(href)})` : label;
        }
        case "br":
          return "\n";
        case "img":
          return node.attrs.src ? `![${escapeText(node.attrs.alt ?? "")}](${escapeUrl(node.attrs.src)})` : "";
        case "iframe":
          return parseVideoUrl(node.attrs.src)?.watchUrl ?? "";
        default:
          return inner();
      }
    })
    .join("");
}

/** Une ligne de texte qui commence comme un bloc Markdown (titre, liste…) est échappée. */
function escapeLineStart(line: string): string {
  if (/^\d+[.)]\s/.test(line)) return line.replace(/[.)]/, "\\$&");
  if (/^(#{1,6}\s|[-+]\s|>|\||(-{3,}|_{3,})$|```)/.test(line)) return `\\${line}`;
  return line;
}

const paragraphText = (nodes: Child[]) =>
  inlineMarkdown(nodes)
    .split("\n")
    .map((line) => escapeLineStart(line.trim()))
    .join("\n")
    .trim();

function listMarkdown(list: Element, depth: number): string[] {
  const lines: string[] = [];
  let n = 0;
  for (const item of list.children) {
    if (typeof item === "string" || item.tag !== "li") continue;
    n += 1;
    const marker = list.tag === "ol" ? `${n}.` : "-";
    const text: string[] = [];
    const nested: string[] = [];
    for (const child of item.children) {
      if (typeof child !== "string" && (child.tag === "ul" || child.tag === "ol")) nested.push(...listMarkdown(child, depth + 1));
      else if (typeof child !== "string" && child.tag === "p") text.push(inlineMarkdown(child.children).replace(/\s*\n\s*/g, " ").trim());
      else text.push(inlineMarkdown([child]).replace(/\s*\n\s*/g, " ").trim());
    }
    lines.push(`${"  ".repeat(depth)}${marker} ${text.filter(Boolean).join(" ")}`, ...nested);
  }
  return lines;
}

function tableMarkdown(table: Element): string {
  const rows: Element[] = [];
  const collect = (el: Element) => {
    for (const child of el.children) {
      if (typeof child === "string") continue;
      if (child.tag === "tr") rows.push(child);
      else collect(child);
    }
  };
  collect(table);
  const cells = rows.map((row) =>
    row.children
      .filter((c): c is Element => typeof c !== "string" && (c.tag === "th" || c.tag === "td"))
      .map((cell) => ({ header: cell.tag === "th", text: inlineMarkdown(cell.children).replace(/\s+/g, " ").trim() })),
  );
  if (cells.length === 0) return "";
  const width = Math.max(...cells.map((row) => row.length), 1);
  const hasHeader = cells[0].length > 0 && cells[0].every((cell) => cell.header);
  const line = (row: string[]) => `| ${Array.from({ length: width }, (_, i) => row[i] ?? "").join(" | ")} |`;
  const header = hasHeader ? cells[0].map((c) => c.text) : [];
  const body = (hasHeader ? cells.slice(1) : cells).map((row) => row.map((c) => c.text));
  return [line(header), line(Array(width).fill("---")), ...body.map(line)].join("\n");
}

function blocksMarkdown(nodes: Child[]): string[] {
  const blocks: string[] = [];
  let loose: Child[] = [];
  const flushLoose = () => {
    const text = paragraphText(loose);
    if (text) blocks.push(text);
    loose = [];
  };
  for (const node of nodes) {
    if (typeof node === "string" || !["p", "h1", "h2", "h3", "h4", "ul", "ol", "blockquote", "pre", "hr", "img", "iframe", "table"].includes(node.tag)) {
      loose.push(node);
      continue;
    }
    flushLoose();
    switch (node.tag) {
      case "p": {
        const text = paragraphText(node.children);
        if (text) blocks.push(text);
        break;
      }
      case "h1":
      case "h2":
        blocks.push(`## ${inlineMarkdown(node.children).replace(/\s+/g, " ").trim()}`);
        break;
      case "h3":
      case "h4":
        blocks.push(`### ${inlineMarkdown(node.children).replace(/\s+/g, " ").trim()}`);
        break;
      case "ul":
      case "ol":
        blocks.push(listMarkdown(node, 0).join("\n"));
        break;
      case "blockquote":
        blocks.push(
          blocksMarkdown(node.children)
            .join("\n\n")
            .split("\n")
            .map((line) => (line ? `> ${line}` : ">"))
            .join("\n"),
        );
        break;
      case "pre":
        blocks.push(`\`\`\`\n${textOf(node).replace(/\n$/, "")}\n\`\`\``);
        break;
      case "hr":
        blocks.push("---");
        break;
      case "img":
      case "iframe": {
        const media = inlineMarkdown([node]);
        if (media) blocks.push(media);
        break;
      }
      case "table":
        blocks.push(tableMarkdown(node));
        break;
    }
  }
  flushLoose();
  return blocks.filter(Boolean);
}

/**
 * HTML de l'éditeur → Markdown lisible par un agent, que markdownToHtml sait relire sans perte
 * (sauf soulignement et cellules fusionnées, que le Markdown ne connaît pas).
 */
export function htmlToMarkdown(html: string | null | undefined): string {
  return blocksMarkdown(parse(sanitizeRichText(html ?? "")).children).join("\n\n");
}

/** Raccourcit un texte Markdown sans couper un mot. */
export function truncateMarkdown(markdown: string, max: number): string {
  if (markdown.length <= max) return markdown;
  const cut = markdown.slice(0, max - 1);
  const space = cut.search(/\s\S*$/);
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
