// Plain JS, so scripts/ can use it at build time; the types are in routeRows.d.ts.

export const serviceLabels = (t) => ({
  s: t("Seasonal"),
  c: t("Charter"),
  sc: t("Seasonal charter"),
});

export const isService = (marker) => marker === "s" || marker === "c" || marker === "sc";

/** A row per airline. A code's `:s`, `:c` or `:sc` marker becomes the row's service. */
export const legsOf = (pairs) =>
  pairs.flatMap(([src, dst, codes]) =>
    codes.map((code) => {
      const [airline, marker] = code.split(":");
      return isService(marker) ? [airline, src, dst, marker] : [airline, src, dst];
    }),
  );
