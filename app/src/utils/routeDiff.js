// Shared by the app and by scripts/pages.js, so it is plain JS.

const key = ([airline, src, dst]) => `${airline}|${src}|${dst}`;

const missingFrom = (rows, other) => {
  const seen = new Set(other.map(key));
  return rows.filter((row) => {
    const k = key(row);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** An airline swap on the same pair counts as one lost and one added route. */
export const routeChanges = (from, to) => ({
  added: missingFrom(to, from),
  lost: missingFrom(from, to),
});
