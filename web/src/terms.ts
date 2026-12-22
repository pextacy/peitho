import type { Extra, Unit } from "@peitho/shared";
import { t } from "./i18n";

export function perUnit(unit: Unit): string {
  switch (unit) {
    case "hour": return t("per hour");
    case "day": return t("per day");
    case "month": return t("per month");
    case "total": return t("in total");
  }
}

export const extraName = (extra: Extra): string => (extra === "start_day" ? t("start date") : t("days of work"));
