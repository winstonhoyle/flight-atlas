import fs from "node:fs";
import { describe, expect, it } from "vitest";

const TOKENS = "src/styles/tokens.css";
const SPACING =
  /^\s*((?:margin|padding|gap|row-gap|column-gap|inset|top|right|bottom|left|outline-offset|scroll-margin|scroll-padding)(?:-[a-z-]+)?)\s*:([^;]+);/gm;
// What may stand beside a step: no space, centering, and the sizes controls are placed around.
const ALLOWED =
  /var\(--fa-(?:space-[a-z0-9]+|map-bottom|target-min)\)|calc\(|\)|\b(?:auto|inherit)\b|-1 \*|\b0\b(?!\.)|[+\s]/g;

/** Spacing declarations that use something other than a step. */
const rawSpacing = (css) =>
  [...css.matchAll(SPACING)]
    .filter(([, , value]) => value.replace(ALLOWED, "") !== "")
    .map(([, name, value]) => `${name}:${value}`);

describe("spacing", () => {
  it.each([
    ["margin: 0 auto;", 0],
    ["padding: var(--fa-space-05) 0;", 0],
    ["margin-right: calc(-1 * var(--fa-space-2));", 0],
    ["padding: 0.125rem 0;", 1],
    ["gap: 8px;", 1],
    ["margin: -4px;", 1],
    ["padding: calc(var(--fa-space-1) + 3px);", 1],
    ["margin-left: 0.15em;", 1],
    ["padding: 5%;", 1],
  ])("reads %s", (css, count) => expect(rawSpacing(css)).toHaveLength(count));

  it("uses only the steps in tokens.css", () => {
    const files = fs
      .readdirSync("src", { recursive: true })
      .filter((file) => file.endsWith(".css"))
      .map((file) => `src/${file.replaceAll("\\", "/")}`)
      .filter((file) => file !== TOKENS);
    expect(files.length).toBeGreaterThan(20);
    const raw = files.flatMap((file) =>
      rawSpacing(fs.readFileSync(file, "utf8")).map((found) => `${file}: ${found}`),
    );
    expect(raw).toEqual([]);
  });

  it("has the same steps and values in DESIGN.md as in tokens.css", () => {
    const tokens = [...fs.readFileSync(TOKENS, "utf8").matchAll(/(--fa-space-\w+): ([^;]+);/g)];
    const documented = [
      ...fs.readFileSync("../DESIGN.md", "utf8").matchAll(/^\| `(--fa-space-\w+)` +\| `([^`]+)`/gm),
    ];
    expect(documented.map((m) => m.slice(1))).toEqual(tokens.map((m) => m.slice(1)));
  });
});
