import { beforeEach, describe, expect, it } from "vitest";
import { makeSortable } from "./sortTables.js";

const table = (rows) => {
  const { document } = globalThis;
  document.body.innerHTML = `<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody>${rows
    .map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`)
    .join("")}</tbody></table>`;
  const element = document.querySelector("table");
  makeSortable(element);
  return {
    press: (i) => element.querySelectorAll("th button")[i].click(),
    column: (i) => [...element.tBodies[0].rows].map((row) => row.cells[i].textContent),
    sorts: () => [...element.querySelectorAll("th")].map((th) => th.getAttribute("aria-sort")),
  };
};

describe("sortable tables", () => {
  let t;
  beforeEach(() => {
    t = table([
      ["Zed", "9"],
      ['<a href="/x">Émile</a>', "1,200"],
      ["Frontier", "42"],
    ]);
  });

  it("starts in the article's order, and sorts names from A", () => {
    expect(t.column(0)).toEqual(["Zed", "Émile", "Frontier"]);
    t.press(0);
    expect(t.column(0)).toEqual(["Émile", "Frontier", "Zed"]);
    t.press(0);
    expect(t.column(0)).toEqual(["Zed", "Frontier", "Émile"]);
  });

  it("sorts numbers as numbers, largest first, and says which column is sorted", () => {
    t.press(0);
    t.press(1);
    expect(t.column(1)).toEqual(["1,200", "42", "9"]);
    expect(t.sorts()).toEqual([null, "descending"]);
    t.press(1);
    expect(t.column(1)).toEqual(["9", "42", "1,200"]);
    expect(t.sorts()).toEqual([null, "ascending"]);
  });

  it("sorts dates by day, with cells that have none last both ways", () => {
    t = table([
      ["a", "June 4 to September 7"],
      ["b", "No date found"],
      ["c", "February 4 to May 2"],
      ["d", "May 19 to September 8"],
    ]);
    t.press(1);
    expect(t.column(0)).toEqual(["c", "d", "a", "b"]);
    t.press(1);
    expect(t.column(0)).toEqual(["a", "d", "c", "b"]);
  });
});
