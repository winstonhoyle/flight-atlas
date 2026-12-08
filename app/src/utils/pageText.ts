/** Where a link opens the list: `/ATL#list`. The build gives the text after the map this id. */
export const LIST_HASH = "#list";

const trimmed = (path: string) => path.toLowerCase().replace(/\/+$/, "");

/**
 * Takes the text the build writes after the map out of the page, so the map is all of it. The list
 * leaves out its footer and articles. `heading` is the page's H1 before the app replaces it, `path`
 * is the page the text is about, and `open` whether the link asked to see it.
 */
export const takePageText = () => {
  const element = document.querySelector<HTMLElement>(LIST_HASH);
  element?.remove();
  element?.querySelectorAll("footer, .articles").forEach((part) => part.remove());
  const { pathname, hash } = window.location;
  return {
    element,
    heading: document.querySelector("#root > main > h1")?.textContent ?? null,
    open: !!element && hash === LIST_HASH,
    isAbout: (path: string) => !!element && trimmed(path) === trimmed(pathname),
  };
};
