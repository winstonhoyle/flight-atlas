import type { Translate } from "@/i18n/translate";
import type { RoutePair, RouteRow, Service } from "@/types";

export const serviceLabels: (t: Translate) => Record<Service, string>;
export const isService: (marker: string | undefined) => marker is Service;
export const legsOf: (pairs: RoutePair[]) => RouteRow[];
