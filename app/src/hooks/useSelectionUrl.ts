import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useI18n } from "@/i18n/context";
import { SITE_URL, alternates } from "@/i18n/translate";
import { monthsQuery, parseMonths, type MonthView } from "@/utils/monthLinks";
import { buildSelectionPath, parseSelectionPath, type Selection } from "@/utils/selectionPath";

type Options = {
  /** Whether the data of the URL's months has loaded, so its selection can be checked against it. */
  ready: boolean;
  selection: Selection;
  view: MonthView | null;
  readMonths: () => void;
  resolve: (selection: Selection) => Selection;
  apply: (selection: Selection) => void;
  title: string;
};

/** The path and months of the URL, without parameters that belong to neither. */
const location = () => window.location.pathname + monthsQuery(parseMonths(window.location.search));

export const useSelectionUrl = ({
  ready,
  selection,
  view,
  readMonths,
  resolve,
  apply,
  title,
}: Options) => {
  const appliedRef = useRef(false);
  const [visit, setVisit] = useState(0);
  const { href } = useI18n();
  const query = monthsQuery(view);

  const applyLocation = useEffectEvent(() => {
    const wanted = resolve(parseSelectionPath(window.location.pathname));
    apply(wanted);
    const url = href(buildSelectionPath(wanted)) + query;
    if (url !== location()) window.history.replaceState(null, "", url);
  });

  const { airport, destination, airline } = selection;

  // Before the effect that applies the URL, so the selection it replaces is never pushed.
  useEffect(() => {
    if (!appliedRef.current) return;
    const url = href(buildSelectionPath({ airport, destination, airline })) + query;
    if (url !== location()) window.history.pushState(null, "", url);
  }, [airport, destination, airline, query, href]);

  useEffect(() => {
    if (!ready || appliedRef.current) return;
    appliedRef.current = true;
    applyLocation();
  }, [ready, visit]);

  const onPopState = useEffectEvent(() => {
    appliedRef.current = false;
    readMonths();
    setVisit((n) => n + 1);
  });

  useEffect(() => {
    const listener = () => onPopState();
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, []);

  useEffect(() => {
    const path = buildSelectionPath({ airport, destination, airline });
    document.title = title;
    document
      .querySelector('link[rel="canonical"]')
      ?.setAttribute("href", `${SITE_URL}${href(path)}`);
    for (const { hreflang, href: alternate } of alternates(path)) {
      document
        .querySelector(`link[rel="alternate"][hreflang="${hreflang}"]`)
        ?.setAttribute("href", alternate);
    }
  }, [airport, destination, airline, title, href]);
};
