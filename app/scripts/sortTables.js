// Runs in the browser, on article pages: makes the tables sortable by their column headers. The build
// copies it to dist/. Without it, the tables are plain and in the article's order.

const text = (row, column) => row.cells[column].textContent.trim();
const asNumber = (value) => (/^-?[\d,.]+$/.test(value) ? Number(value.replaceAll(",", "")) : NaN);
// "February 4 to May 2" is February 4; the year only has to be the same for every cell.
const asDate = (value) =>
  /^[A-Z][a-z]+ \d/.test(value) ? Date.parse(`${value.split(" to ")[0]} 2000`) : NaN;

/** A column's values to sort by: numbers or dates if that is what it has, else text. */
const keysOf = (values) => {
  for (const parse of [asNumber, asDate]) {
    const keys = values.map(parse);
    const read = keys.filter((key) => !Number.isNaN(key)).length;
    if (read > values.length / 2) return { keys, numeric: parse === asNumber };
  }
  return { keys: values, numeric: false };
};

const compare = (a, b) => (typeof a === "string" ? a.localeCompare(b) : a - b);

/** Rows of one column's order. Cells that aren't the column's kind, such as "No date found", stay last. */
export const sortedRows = (rows, column, ascending) => {
  const { keys } = keysOf(rows.map((row) => text(row, column)));
  return rows
    .map((row, i) => ({ row, key: keys[i] }))
    .sort((a, b) => {
      const [noA, noB] = [Number.isNaN(a.key), Number.isNaN(b.key)];
      if (noA || noB) return noA - noB;
      return ascending ? compare(a.key, b.key) : compare(b.key, a.key);
    })
    .map(({ row }) => row);
};

/** Puts a button in each header of a table. The first press shows the largest number, or A first. */
export const makeSortable = (table) => {
  const body = table.tBodies[0];
  const headers = [...table.tHead.rows[0].cells];
  headers.forEach((header, column) => {
    const button = table.ownerDocument.createElement("button");
    button.type = "button";
    button.append(...header.childNodes);
    header.append(button);
    button.addEventListener("click", () => {
      const rows = [...body.rows];
      const { numeric } = keysOf(rows.map((row) => text(row, column)));
      const before = header.getAttribute("aria-sort");
      const ascending = before ? before === "descending" : !numeric;
      headers.forEach((other) => other.removeAttribute("aria-sort"));
      header.setAttribute("aria-sort", ascending ? "ascending" : "descending");
      body.append(...sortedRows(rows, column, ascending));
    });
  });
};

globalThis.document
  ?.querySelectorAll(".blog article table")
  .forEach((table) => table.tBodies[0]?.rows.length > 1 && makeSortable(table));
