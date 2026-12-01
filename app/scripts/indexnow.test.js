import { describe, expect, it } from "vitest";
import { INDEXNOW_KEY, batches, changedUrls, payload, sitemapUrls } from "./indexnow.js";

describe("indexnow", () => {
  it("reads every page from the sitemap, not its language alternates", () => {
    const xml = `<urlset><url><loc>https://flightatlas.io/ATL</loc><lastmod>2026-12-01</lastmod>
      <xhtml:link rel="alternate" hreflang="es-419" href="https://flightatlas.io/es/ATL"/></url>
      <url><loc>https://flightatlas.io/es/ATL</loc></url></urlset>`;
    expect(sitemapUrls(xml)).toEqual([
      { loc: "https://flightatlas.io/ATL", lastmod: "2026-12-01" },
      { loc: "https://flightatlas.io/es/ATL", lastmod: undefined },
    ]);
  });

  describe("changedUrls", () => {
    const sitemap = (pages) =>
      Object.entries(pages)
        .map(([loc, day]) => `<url>\n<loc>${loc}</loc>\n<lastmod>${day}</lastmod>\n</url>`)
        .join("\n");
    const live = sitemap({ a: "2026-12-01", b: "2026-12-01", gone: "2026-12-01" });

    it("has new pages and those with a new lastmod", () => {
      const next = sitemap({ a: "2026-12-01", b: "2026-12-05", c: "2026-12-05" });
      expect(changedUrls(next, live)).toEqual(["b", "c"]);
      expect(changedUrls(live, live)).toEqual([]);
    });

    it.each(["", "<html>Not found</html>"])("has every page when the live one is %j", (text) => {
      expect(changedUrls(live, text)).toEqual(["a", "b", "gone"]);
    });
  });

  it("splits the URLs into requests of at most 10,000", () => {
    const urls = Array.from({ length: 10001 }, (_, i) => `u${i}`);
    expect(batches(urls).map((b) => b.length)).toEqual([10000, 1]);
    expect(batches([])).toEqual([]);
  });

  it("names the host and where its key is served", () => {
    expect(payload(["https://flightatlas.io/"])).toEqual({
      host: "flightatlas.io",
      key: INDEXNOW_KEY,
      keyLocation: `https://flightatlas.io/${INDEXNOW_KEY}.txt`,
      urlList: ["https://flightatlas.io/"],
    });
  });
});
