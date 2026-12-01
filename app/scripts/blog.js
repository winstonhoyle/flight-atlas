// Reads the articles in content/blog.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Marked, Renderer } from "marked";
import { SITE_URL } from "../src/i18n/translate.js";
import { monthKey } from "../src/utils/monthLinks.js";
import { mapBlock, rowsShown } from "./mapBlock.js";
import { escapeHtml, titleCase } from "./pages.js";

export const BLOG_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "content",
  "blog",
);

const TEXTS = ["title", "description", "date", "updated", "author"];
const LISTS = ["airlines", "airports", "sources"];
const REQUIRED = ["title", "description", "date", "author"];

const unquoted = (text) => /^(["'])(.*)\1$/.exec(text)?.[2] ?? text;

/**
 * `{ fields, body }` of a Markdown file. The front matter is `key: value`, `key: [A, B]`, or a key
 * followed by `- item` lines. An unknown or repeated key is an error, so a typo can't publish a draft.
 */
export const parseFrontMatter = (text) => {
  const source = text.trimStart().replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(source);
  if (!match) {
    if (source.startsWith("---")) throw new Error("the front matter has no closing ---");
    return { fields: { draft: false }, body: source };
  }
  const fields = {};
  let list = null;
  for (const line of match[1].split("\n")) {
    if (!line.trim()) continue;
    const item = /^\s*-\s+(.+)$/.exec(line);
    const pair = /^(\w+):\s*(.*)$/.exec(line);
    if (item && list) {
      fields[list].push(unquoted(item[1].trim()));
      continue;
    }
    if (!pair) throw new Error(`can't read the front matter line "${line}"`);
    const [key, value] = [pair[1], pair[2].trim()];
    if (Object.hasOwn(fields, key)) throw new Error(`"${key}" is there twice`);
    list = null;
    if (LISTS.includes(key)) {
      const inline = /^\[(.*)\]$/.exec(value);
      if (value && !inline) throw new Error(`"${key}" must be a list`);
      fields[key] = (inline?.[1].split(",") ?? []).map((v) => unquoted(v.trim())).filter(Boolean);
      if (!value) list = key;
    } else if (key === "draft") {
      if (value !== "true" && value !== "false") throw new Error('"draft" must be true or false');
      fields.draft = value === "true";
    } else if (TEXTS.includes(key)) {
      fields[key] = unquoted(value);
    } else {
      throw new Error(`unknown field "${key}"`);
    }
  }
  return { fields: { draft: false, ...fields }, body: source.slice(match[0].length) };
};

/** A link the site or the web can open. `javascript:` and the like are errors. */
const checkedLink = (href) => {
  const url = URL.canParse(href, SITE_URL) ? new URL(href, SITE_URL) : null;
  if (url?.protocol !== "http:" && url?.protocol !== "https:") {
    throw new Error(`"${href}" isn't an http(s) link`);
  }
};

const PLAIN_PAGES = [
  "/",
  "/about",
  "/airlines",
  "/airports",
  "/blog",
  "/changes",
  "/docs",
  "/errors",
  "/rankings",
];

/** Whether a link within the site shows something: the page exists, and the map has the airport, airline or route. */
export const isLive = (href, known, slugs = []) => {
  const { origin, pathname, search } = new URL(href, SITE_URL);
  if (origin !== SITE_URL) return true;
  const [, section, name] = /^\/(blog|changes)\/([^/]+)$/.exec(pathname) ?? [];
  if (section === "blog") return slugs.includes(name);
  if (!known) return true;
  if (section === "changes") return known.history.some(({ to }) => monthKey(to) === name);
  const rows = rowsShown(search, known);
  if (!rows) return false;
  if (PLAIN_PAGES.includes(pathname)) return true;
  const match =
    /^(?:\/(?<from>[A-Z]{3}))?(?:\/(?<to>[A-Z]{3})|\/airline\/(?<airline>[A-Z0-9]{2,3}))?$/.exec(
      pathname,
    );
  if (!match) return false;
  // "/ATL" alone can match either airport group.
  const { from, to, airline } = match.groups;
  const [src, dst] = from ? [from, to] : [to];
  return rows.some(
    (row) =>
      (!src || row[1] === src) && (!dst || row[2] === dst) && (!airline || row[0] === airline),
  );
};

const rendererFor = (drawMap, links) => ({
  html: ({ text }) => escapeHtml(text),
  // marked keeps entities in an href, and a browser would decode one into "javascript:".
  link({ href, tokens }) {
    checkedLink(href);
    links.push(href);
    return `<a href="${escapeHtml(href)}">${this.parser.parseInline(tokens)}</a>`;
  },
  image: ({ href }) => {
    throw new Error(`images aren't supported: "${href}"`);
  },
  heading: ({ depth }) => {
    if (depth === 1) throw new Error("the title is the H1; headings in the text start at ##");
    return false;
  },
  code: ({ lang, text }) => (lang === "map" ? drawMap(text) : false),
  table(token) {
    if (!token.caption) throw new Error('a table needs a "Table: …" line above it, its caption');
    const caption = escapeHtml(token.caption);
    const html = Renderer.prototype.table
      .call(this, token)
      .replace("<table>", () => `<table><caption>${caption}</caption>`)
      .replace(/<th(?=[ >])/g, '<th scope="col"');
    return `<div class="scroll" role="region" aria-label="${caption}" tabindex="0">${html}</div>`;
  },
});

/** Text without its Markdown: `**a** [b](/c)` is "a b". */
const plainText = (tokens) =>
  tokens
    .map((t) => (t.type === "br" ? " " : t.tokens ? plainText(t.tokens) : t.text))
    .join("")
    .replace(/\s+/g, " ");

/**
 * Markdown as `{ html, questions, links }`. Raw HTML is shown as text. A heading that ends in "?" and the
 * paragraph after it are a question and its answer, for the page's FAQPage. `drawMap` gives a map
 * block's HTML.
 */
export const renderMarkdown = (text, drawMap = () => "") => {
  const links = [];
  const marked = new Marked({ renderer: rendererFor(drawMap, links) });
  const tokens = marked.lexer(text);
  const captions = new Set();
  const blocks = tokens.filter((t) => t.type !== "space");
  blocks.forEach((token, i) => {
    const caption = /^Table: (.+)$/.exec(blocks[i - 1]?.text ?? "");
    if (token.type !== "table" || blocks[i - 1]?.type !== "paragraph" || !caption) return;
    token.caption = caption[1];
    captions.add(blocks[i - 1]);
  });
  const questions = blocks.flatMap((token, i) => {
    const next = blocks[i + 1];
    return token.type === "heading" && token.text.endsWith("?") && next?.type === "paragraph"
      ? [{ question: plainText(token.tokens), answer: plainText(next.tokens) }]
      : [];
  });
  return { html: marked.parser(tokens.filter((t) => !captions.has(t))), questions, links };
};

const checkDate = (name, value) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!date || Number.isNaN(Number(date)) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`"${name}" must be a date such as 2026-12-01`);
  }
};

const readArticle = (slug, month, { fields, body }, known, drawMap) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("the name must be lowercase letters, digits and single hyphens");
  }
  for (const name of REQUIRED) {
    if (!fields[name]) throw new Error(`"${name}" is missing`);
  }
  const { date, updated = date, airlines = [], airports = [], sources = [] } = fields;
  checkDate("date", date);
  checkDate("updated", updated);
  if (!date.startsWith(`${month}-`)) throw new Error(`"date" is outside its folder's month`);
  if (updated < date) throw new Error('"updated" is before "date"');
  if (known) {
    const unknown = [
      ...airlines.filter((code) => !Object.hasOwn(known.airlines, code)),
      ...airports.filter((code) => !Object.hasOwn(known.names, code)),
    ];
    if (unknown.length) throw new Error(`unknown airline or airport: ${unknown.join(", ")}`);
  }
  for (const source of sources) {
    if (!/^https?:\/\//.test(source) || !URL.canParse(source)) {
      throw new Error(`the source "${source}" isn't an http(s) URL`);
    }
  }
  const { html, questions, links } = renderMarkdown(body, drawMap);
  const title = titleCase(fields.title);
  return { ...fields, title, slug, updated, airlines, airports, sources, html, questions, links };
};

const markdownFiles = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
        .map((file) => file.replaceAll(path.sep, "/"))
        .sort()
    : [];

/**
 * The articles in a folder, newest first. `known` has the `names` of airports and
 * `airlines` of every snapshot, their `coords`, their rows as `months`, and the `history`; without it, as with the API down, codes and map links aren't checked and
 * maps are left out. `dropMaps` leaves out a map that can't be drawn, with a warning, instead of throwing. Drafts are
 * checked too, but left out unless asked for. An error names its file.
 */
export const loadBlog = (dir, known = null, { drafts = false, dropMaps = false } = {}) => {
  const articles = [];
  const slugs = new Map();
  const linked = [];
  for (const file of markdownFiles(dir)) {
    const warn = (message) => console.warn(`blog: ${file}: ${message}`);
    const drawMap = (text) => {
      try {
        if (!known) throw new Error("there is no data");
        return mapBlock(text, known, warn);
      } catch (err) {
        if (known && !dropMaps) throw err;
        warn(`a map was left out: ${err.message}`);
        return "";
      }
    };
    try {
      const place = /^(\d{4})\/(0[1-9]|1[0-2])\/([^/]+)\.md$/.exec(file);
      if (!place) throw new Error("articles go in <year>/<month>/");
      const [, year, number, slug] = place;
      const month = `${year}-${number}`;
      const parsed = parseFrontMatter(fs.readFileSync(path.join(dir, file), "utf8"));
      const shown = drafts || !parsed.fields.draft;
      if (slugs.has(slug)) throw new Error(`${slugs.get(slug)} has the same name`);
      slugs.set(slug, file);
      const article = readArticle(slug, month, parsed, known, drawMap);
      linked.push({ file, links: article.links, draft: article.draft });
      if (shown) articles.push(article);
    } catch (err) {
      throw new Error(`content/blog/${file}: ${err.message}`, { cause: err });
    }
  }
  // A published article can't link to a draft, which isn't written.
  const published = articles.filter((a) => !a.draft).map((a) => a.slug);
  for (const { file, links, draft } of linked) {
    const dead = links.filter(
      (href) => !isLive(href, known, draft ? [...slugs.keys()] : published),
    );
    if (dead.length) throw new Error(`content/blog/${file}: dead links: ${dead.join(", ")}`);
  }
  articles.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
  return articles;
};
