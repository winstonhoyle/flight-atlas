import { describe, expect, it } from "vitest";
import { INDEXNOW_KEY, batches, payload, sitemapUrls } from "./indexnow.js";

describe("indexnow", () => {
  it("reads every page from the sitemap, not its language alternates", () => {
    const xml = `<urlset><url><loc>https://flightatlas.io/ATL</loc>
      <xhtml:link rel="alternate" hreflang="es-419" href="https://flightatlas.io/es/ATL"/></url>
      <url><loc>https://flightatlas.io/es/ATL</loc></url></urlset>`;
    expect(sitemapUrls(xml)).toEqual([
      "https://flightatlas.io/ATL",
      "https://flightatlas.io/es/ATL",
    ]);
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
