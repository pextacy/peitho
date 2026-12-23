import type { Extra, Mode, Unit } from "@peitho/shared";
import { money, t } from "../i18n";
import { extraName, perUnit } from "../terms";

/** What both sides agree to before anyone seals. The same words when opening a room and inside it. */
export function Terms({ terms }: { terms: { currency: string; unit: Unit; mode: Mode; step: number; extras: Extra[] } }) {
  return (
    <>
      <p>
        {t("Priced in {currency}, {per}.", { currency: terms.currency, per: perUnit(terms.unit) })}{" "}
        {terms.mode === "signal"
          ? t("You both learn whether your ranges overlap, and nothing else.")
          : t("If your ranges overlap, you both see a random price that suits you both, in steps of {step}.", { step: money(terms.step, terms.currency) })}
      </p>
      {terms.extras.length > 0 && (
        <p>{t("You also compare: {list}.", { list: terms.extras.map(extraName).join(", ") })} {t("You get one answer for everything together. If it's no, it doesn't say which part didn't fit.")}</p>
      )}
    </>
  );
}
