import { decimals, type Extra, type Mode, type Role, type RoomState, type Unit } from "@peitho/shared";
import { locale, t } from "./i18n";

export function perUnit(unit: Unit): string {
  switch (unit) {
    case "hour": return t("per hour");
    case "day": return t("per day");
    case "month": return t("per month");
    case "total": return t("in total");
  }
}

export const extraName = (extra: Extra): string => (extra === "start_day" ? t("start date") : t("days of work"));

/** Minor units to "50" or "12.5"; links always use a dot. */
const plainStep = (minor: number, currency: string) => String(minor / 10 ** decimals(currency));

/** A link to a new room with these terms filled in. It carries terms only, never a limit. */
export function termsLink(o: { role: Role; title: string; currency: string; unit: Unit; mode: Mode; step: number; extras: Extra[]; rate?: boolean }): string {
  const query = new URLSearchParams({ ...(o.rate ? { rate: "1" } : {}), role: o.role, title: o.title, currency: o.currency, unit: o.unit, mode: o.mode });
  if (o.extras.length) query.set("also", o.extras.join(","));
  if (o.mode === "fair_draw") query.set("step", plainStep(o.step, o.currency));
  return `/new?${query}`;
}

export function stateName(state: RoomState): string {
  switch (state) {
    case "open": return t("Waiting for the other side to join");
    case "joined": return t("Waiting for both numbers");
    case "ready": return t("Both sealed");
    case "settled": return t("Finished: your ranges overlap");
    case "closed": return t("Finished: no overlap");
    case "expired": return t("Expired");
  }
}
export const day = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
