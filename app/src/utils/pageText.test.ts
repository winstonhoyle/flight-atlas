import { describe, expect, it } from "vitest";
import { takePageText } from "./pageText";

const take = (url: string, html: string) => {
  window.history.replaceState(null, "", url);
  document.body.innerHTML = html;
  return takePageText();
};

describe("takePageText", () => {
  it("takes the text out of the page and knows whose it is", () => {
    const text = take(
      "/ATL/",
      '<div id="root"><main><h1>Flights from ATL</h1></main></div><div id="list">Text<div class="articles">News</div><footer>Links</footer></div>',
    );
    expect(document.getElementById("list")).toBeNull();
    expect(text.element).toHaveTextContent(/^Text$/);
    expect(text.heading).toBe("Flights from ATL");
    expect([text.open, text.isAbout("/atl"), text.isAbout("/BOS")]).toEqual([false, true, false]);
  });

  it("opens when the link asks for it, if there is text", () => {
    expect(take("/ATL#list", '<div id="list"></div>').open).toBe(true);
    expect(take("/ATL/BOS#list", "")).toMatchObject({ element: null, open: false });
  });
});
