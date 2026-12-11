// Cloudflare Pages runs this before serving app/dist. Built files are served as they are. A path with
// no file is answered only if it's a map URL whose airports and airlines all have pages: with its
// canonical spelling (301), or with the app. Anything else gets the 404 page.
import {
  canonicalPath,
  isAppOnly,
  namedPages,
} from "../app/src/utils/selectionUrl.ts";
import { localeOf, withLocale } from "../app/src/i18n/translate.js";

export const onRequest = async ({ request, next, env }) => {
  const response = await next();
  if (response.status !== 404) return response;

  const url = new URL(request.url);
  const asset = (path) => env.ASSETS.fetch(new URL(path, url));
  const canonical = canonicalPath(url.pathname);
  if (!canonical) return response;
  const pages = await Promise.all(namedPages(canonical).map(asset));
  if (!pages.every((page) => page.ok)) return response;

  if (canonical !== url.pathname) {
    return Response.redirect(
      new URL(canonical + url.search, url).toString(),
      301,
    );
  }
  if (isAppOnly(url.pathname)) {
    // The app's shell, at the map URL itself, so the app opens on that selection.
    const app = await asset(withLocale("/app", localeOf(url.pathname)));
    return new Response(app.body, { status: 200, headers: app.headers });
  }
  return response;
};
