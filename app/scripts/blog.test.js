import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isLive, loadBlog, parseFrontMatter, renderMarkdown } from "./blog.js";

const LOST = [
  ["N0", "JFK", "LGW"],
  ["N0", "LGW", "JFK"],
];
const KNOWN = {
  names: { JFK: "Kennedy" },
  airlines: { N0: "Norse" },
  months: new Map([
    ["2026-12", [["BA", "JFK", "LHR"]]],
    ["2026-11", [...LOST, ["BA", "JFK", "LHR"]]],
  ]),
  history: [
    {
      from: { year: 2026, month: 11 },
      to: { year: 2026, month: 12 },
      added: [],
      lost: LOST,
      unreadable: [],
    },
  ],
};
const FRONT = {
  title: "Norse: its routes",
  description: "About Norse.",
  date: "2026-12-01",
  author: "Winston Hoyle",
  airlines: "[N0]",
  airports: "[JFK]",
  sources: "\n  - https://example.com/a",
};
const file = (changes = {}, body = "Text.") =>
  `---\n${Object.entries({ ...FRONT, ...changes })
    .filter(([, value]) => value !== null)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n")}\n---\n\n${body}\n`;

let dir;
const save = (name, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "blog-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true }));

describe("parseFrontMatter", () => {
  it("reads texts, both kinds of list, and Windows line ends", () => {
    const { fields, body } = parseFrontMatter(file({ title: '"A: b"' }).replaceAll("\n", "\r\n"));
    expect(fields).toMatchObject({
      title: "A: b",
      airlines: ["N0"],
      sources: ["https://example.com/a"],
      draft: false,
    });
    expect(body.trim()).toBe("Text.");
  });

  it.each([
    ["drafts: true", "unknown field"],
    ["draft: yes", "true or false"],
    ["draft:", "true or false"],
    ["title: a\ntitle: b", "there twice"],
    ["airlines: N0", "must be a list"],
    ["- N0", "can't read"],
  ])("refuses %j", (text, message) => {
    expect(() => parseFrontMatter(`---\n${text}\n---\n`)).toThrow(message);
  });

  it("refuses front matter that never closes", () => {
    expect(() => parseFrontMatter("---\ndraft: true\n")).toThrow("no closing");
  });
});

describe("loadBlog", () => {
  it("is empty without the folder", () => {
    expect(loadBlog(path.join(dir, "none"))).toEqual([]);
  });

  it("reads articles newest first", () => {
    save("2026/11/older.md", file({ date: "2026-11-05" }));
    save("2026/12/newer.md", file());
    const articles = loadBlog(dir, KNOWN);
    expect(articles.map((a) => a.slug)).toEqual(["newer", "older"]);
    expect(articles[0]).toMatchObject({
      title: "Norse: Its Routes",
      updated: "2026-12-01",
      html: "<p>Text.</p>\n",
    });
  });

  it("leaves drafts out unless asked for", () => {
    save("2026/12/a.md", file({ draft: "true" }));
    expect(loadBlog(dir, KNOWN)).toEqual([]);
    const shown = loadBlog(dir, KNOWN, { drafts: true });
    expect(shown).toHaveLength(1);
  });

  it("doesn't check codes while there is no data", () => {
    save("2026/12/a.md", file({ airlines: "[QQ]" }));
    expect(loadBlog(dir)).toHaveLength(1);
  });

  it.each([
    ["2026/12/a.md", { title: null }, '"title" is missing'],
    ["2026/12/a.md", { date: "2026-12-32" }, "must be a date"],
    ["2026/11/a.md", {}, "outside its folder"],
    ["2026/12/a.md", { updated: "2026-11-30" }, "before"],
    ["2026/12/a.md", { airlines: "[QQ]" }, "unknown airline or airport: QQ"],
    ["2026/12/a.md", { airports: "[constructor]" }, "unknown airline or airport"],
    ["2026/12/a.md", { sources: "[javascript:alert(1)]" }, "http(s) URL"],
    ["2026/12/A b.md", {}, "lowercase"],
    ["2026/12/a.md", { lang: "de" }, '"lang" must be one of'],
    ["2026/12/a.md", { translation_of: "b" }, '"translation_of" is for an article in another'],
    ["2026/12/a.md", { lang: "pt", translation_of: "b" }, "names no English article: b"],
    ["a.md", {}, "<year>/<month>/"],
  ])("names %s when %j is wrong", (name, changes, message) => {
    save(name, file(changes));
    expect(() => loadBlog(dir, KNOWN)).toThrow(`content/blog/${name}: `);
    expect(() => loadBlog(dir, KNOWN)).toThrow(message);
  });

  it("reads an article's language, English by default, and keeps its sentence-case title", () => {
    save("2026/12/novas-rotas.md", file({ lang: "pt", title: "Novas rotas no Brasil" }));
    save("2026/12/new-routes.md", file());
    const [en, pt] = loadBlog(dir, KNOWN);
    expect(en).toMatchObject({ lang: "en", versions: { en: "/blog/new-routes" } });
    expect(pt).toMatchObject({
      lang: "pt",
      title: "Novas rotas no Brasil",
      versions: { pt: "/blog/novas-rotas" },
    });
  });

  it("links a translation and its English article both ways", () => {
    save("2026/12/routes.md", file());
    save("2026/12/rotas.md", file({ lang: "pt", translation_of: "routes" }));
    const versions = { en: "/blog/routes", pt: "/blog/rotas" };
    expect(loadBlog(dir, KNOWN).map((a) => a.versions)).toEqual([versions, versions]);
  });

  it("leaves a draft translation out of its published article's versions", () => {
    save("2026/12/routes.md", file());
    save("2026/12/rotas.md", file({ lang: "pt", translation_of: "routes", draft: "true" }));
    expect(loadBlog(dir, KNOWN)[0].versions).toEqual({ en: "/blog/routes" });
  });

  it("refuses two translations of one article in the same language", () => {
    save("2026/12/routes.md", file());
    save("2026/12/rotas.md", file({ lang: "pt", translation_of: "routes" }));
    save("2026/12/rotas-2.md", file({ lang: "pt", translation_of: "routes" }));
    expect(() => loadBlog(dir, KNOWN)).toThrow("routes already has a pt translation");
  });

  it("refuses two articles with one URL, even when one is a draft", () => {
    save("2026/11/a.md", file({ date: "2026-11-01", draft: "true" }));
    save("2026/12/a.md", file());
    expect(() => loadBlog(dir, KNOWN)).toThrow("2026/11/a.md has the same name");
  });
});

describe("map blocks in articles", () => {
  const fence = "```";
  const block = `${fence}map\nshow: lost\nairline: N0\nfrom: 2026-11\nto: 2026-12\ncaption: A\n${fence}`;
  const broken = block.replace("N0", "QQ");
  const coords = { JFK: [-73.78, 40.64], LGW: [-0.19, 51.15] };
  const known = { ...KNOWN, coords, placeNames: KNOWN.names };

  it("are drawn in the article", () => {
    save("2026/12/a.md", file({}, block));
    expect(loadBlog(dir, known)[0].html).toContain("<svg");
  });

  it("fail the build and name the file, even in a draft", () => {
    save("2026/12/a.md", file({ draft: "true" }, broken));
    expect(() => loadBlog(dir, known)).toThrow("2026/12/a.md: a map block has an unknown code");
  });

  it.each([
    ["on the scheduled run", known, { dropMaps: true }, broken, "unknown code"],
    ["with the API down", null, {}, block, "no data"],
  ])("are left out with a warning %s", (_, data, options, text, message) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    save("2026/12/a.md", file({}, `Text.\n\n${text}`));
    expect(loadBlog(dir, data, options)[0].html).toBe("<p>Text.</p>\n");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(message));
    warn.mockRestore();
  });
});

describe("isLive", () => {
  const compared = "?from=2026-11&to=2026-12&show=";
  it.each([
    "/JFK",
    "/JFK/LHR",
    "/airline/BA",
    "/JFK/airline/BA",
    "/airline/N0?month=2026-11",
    `/JFK/LGW${compared}lost`,
    `/${compared}added`,
    "/changes/2026-12",
    "/about",
    "/blog/a",
    "/es/JFK",
    "/pt/airline/BA",
    "/pt/blog/b",
    "https://example.com/x",
  ])("accepts %s", (href) => expect(isLive(href, KNOWN, ["/blog/a", "/pt/blog/b"])).toBe(true));

  it.each([
    "/LGW",
    "/JFK/LGW",
    "/airline/N0",
    "/LHR/airline/N0?month=2026-11",
    "/JFK?month=2026-10",
    "/JFK?month=nope",
    `/JFK/LGW${compared}added`,
    `/JFK/LHR${compared}lost`,
    "/changes/2026-11",
    "/abuot",
    "/blog/b",
    "/es/blog/a",
    "/es/LGW",
  ])("refuses %s", (href) => expect(isLive(href, KNOWN, ["/blog/a", "/pt/blog/b"])).toBe(false));
});

describe("links in articles", () => {
  it("names the file with a dead map link, even in a draft", () => {
    save("2026/12/a.md", file({ draft: "true" }, "[x](/JFK/LGW)"));
    expect(() => loadBlog(dir, KNOWN)).toThrow("2026/12/a.md: dead links: /JFK/LGW");
    expect(() => loadBlog(dir)).not.toThrow();
  });

  it("lets a draft link to a draft, but not a published article", () => {
    save("2026/12/a.md", file({ draft: "true" }));
    save("2026/12/b.md", file({ draft: "true" }, "[a](/blog/a)"));
    expect(() => loadBlog(dir, KNOWN)).not.toThrow();
    save("2026/12/b.md", file({}, "[a](/blog/a)"));
    expect(() => loadBlog(dir, KNOWN, { drafts: true })).toThrow("dead links: /blog/a");
  });
});

describe("renderMarkdown", () => {
  it("shows raw HTML as text", () => {
    const { html } = renderMarkdown("<script>alert(1)</script>\n\nA <b onclick=x>b</b>");
    expect(html).not.toMatch(/<(script|b)\b/);
    expect(html).toContain("&lt;script&gt;");
  });

  it.each([
    "[a](javascript:alert(1))",
    "[a](JaVaScRiPt:alert(1))",
    "[a](data:text/html,x)",
    "[a][b]\n\n[b]: vbscript:x",
    "<javascript:alert(1)>",
  ])("refuses the link in %j", (text) => {
    expect(() => renderMarkdown(text)).toThrow("isn't an http(s) link");
  });

  it.each(["java&#10;script:x", "&#106;avascript:x", "javascript&colon;x"])(
    "doesn't let the browser decode %j into a script link",
    (href) => {
      const box = globalThis.document.createElement("div");
      box.innerHTML = renderMarkdown(`[a](${href})`).html;
      expect(box.querySelector("a").protocol).not.toBe("javascript:");
      expect(box.querySelector("a").getAttribute("href")).toBe(href);
    },
  );

  it("keeps links to the site and the web", () => {
    const { html } = renderMarkdown("[a](/ATL?from=2026-11&to=2026-12) [b](https://example.com)");
    expect(html).toContain('href="/ATL?from=2026-11&amp;to=2026-12"');
    expect(html).toContain('href="https://example.com"');
  });

  it("refuses images, a second H1, and a table without a caption", () => {
    expect(() => renderMarkdown("![a](/b.png)")).toThrow("images");
    expect(() => renderMarkdown("# A")).toThrow("start at ##");
    expect(() => renderMarkdown("| A |\n|---|\n| 1 |")).toThrow("caption");
  });

  it("puts a table in a scroll box, with its caption and column headers", () => {
    const { html } = renderMarkdown("Table: Routes & more\n\n| A | B |\n|---|--:|\n| x | 1 |");
    expect(html).toContain('role="region" aria-label="Routes &amp; more" tabindex="0"');
    expect(html).toContain("<table><caption>Routes &amp; more</caption>\n<thead>");
    expect(html).toContain('<th scope="col" align="right">B</th>');
    expect(html).not.toContain("<p>Table:");
  });

  it("finds each question heading with the paragraph that answers it", () => {
    const text = "## Who flies *it*?\n\n**No one** at [JFK](/JFK) & `LGW`.\n\n## Not one\n\nText.";
    expect(renderMarkdown(text).questions).toEqual([
      { question: "Who flies it?", answer: "No one at JFK & LGW." },
    ]);
    expect(renderMarkdown("## Alone?\n\n- a").questions).toEqual([]);
  });

  it("draws a map block, and leaves other code as it is", () => {
    const drawMap = vi.fn(() => "<figure></figure>");
    const { html } = renderMarkdown("```map\nshow: lost\n```\n\n```js\nshow\n```", drawMap);
    expect(drawMap).toHaveBeenCalledExactlyOnceWith("show: lost");
    expect(html).toContain("<figure></figure>");
    expect(html).toContain("<pre><code");
  });
});
