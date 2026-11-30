// Sends every URL in dist/sitemap.xml to IndexNow, which passes them to Bing, Yandex and other
// engines. CI runs it after each deploy: node scripts/indexnow.js
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SITE_URL } from "../src/i18n/translate.js";

/** Public by design: IndexNow reads it from SITE_URL/<key>.txt to confirm the site sent the URLs. */
export const INDEXNOW_KEY = "24832a08a2875fd8083da513f8e12c45";

const ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_URLS = 10000;

export const sitemapUrls = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

/** IndexNow takes at most 10,000 URLs a request. */
export const batches = (urls, size = MAX_URLS) =>
  Array.from({ length: Math.ceil(urls.length / size) }, (_, i) =>
    urls.slice(i * size, (i + 1) * size),
  );

export const payload = (urlList) => ({
  host: new URL(SITE_URL).host,
  key: INDEXNOW_KEY,
  keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
  urlList,
});

const main = async () => {
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
  const urls = sitemapUrls(fs.readFileSync(path.join(dist, "sitemap.xml"), "utf8"));
  for (const urlList of batches(urls)) {
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(payload(urlList)),
        signal: AbortSignal.timeout(30000),
      });
      console.log(`indexnow: ${urlList.length} URLs, HTTP ${res.status}`);
      if (!res.ok) console.warn(`indexnow: ${await res.text()}`);
    } catch (err) {
      // The site is already deployed; a missed submission only delays re-crawling.
      console.warn(`indexnow: not sent (${err.message})`);
    }
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
