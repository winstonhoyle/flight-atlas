// Plain JS, so scripts/ can use it at build time; the types are in groupBy.d.ts.

/** Insertion order, so groups follow the API's airport order. A null key leaves the item out. */
export const groupBy = (items, key) => {
  const groups = new Map();
  for (const item of items) {
    const k = key(item);
    if (k === null) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }
  return groups;
};
