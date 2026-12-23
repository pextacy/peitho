import { useEffect, useState } from "react";
import type { Traction } from "@peitho/shared";
import { api } from "../api";
import { explain } from "../copy";
import { locale, t } from "../i18n";
import { Screen } from "../ui/Screen";

export function TractionPage() {
  const [counts, setCounts] = useState<Traction | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    api<Traction>("/traction").then(setCounts, (e: unknown) => setProblem(explain(e)));
  }, []);

  const rows: [string, number, string][] = counts
    ? [
        [t("Deal rooms completed"), counts.rooms_completed, t("Two different accounts sealed, and the enclave answered.")],
        [t("Deal rooms opened"), counts.rooms_opened, ""],
        [t("Accounts that sealed a number"), counts.deal_dids, t("In deal rooms.")],
        [t("Accounts that played the challenge"), counts.challenge_dids, ""],
        [t("Challenge tries"), counts.challenge_attempts, t("At most one a day for each account.")],
        [t("Tries where Echo gave away her exact floor"), counts.echo_leaks, t("Out of {n} finished tries that wrote to her. Our own count.", { n: counts.echo_tries.toLocaleString(locale()) })],
        [t("All accounts"), counts.human_dids, t("Each counted once, even if it did both.")],
        [t("Starting credits given"), counts.credits_given / 1_000_000, t("From Terminal 3's transfer record.")],
        [t("Team and test accounts left out"), counts.excluded_dids, t("Not in any number above.")],
      ]
    : [];

  const steps: [string, number][] = counts
    ? [
        [t("Invite opened"), counts.funnel.opened],
        [t("Second person signed in"), counts.funnel.signed_in],
        [t("Second person joined"), counts.funnel.joined],
        [t("Second person sealed"), counts.funnel.sealed],
        [t("Answer came back"), counts.funnel.answered],
      ]
    : [];

  return (
    <Screen
      title={t("Who's using Peitho")}
      intro={<p>{t("Counted from Terminal 3's activity log, not from our own analytics. These are accounts, not verified people: one person can have several.")}</p>}
    >
      <p className="problem" role="alert">{problem}</p>
      {counts && (counts.updated_at === null ? <p>{t("There are no counts yet. They appear after the first calls to the contract.")}</p> : (
        <>
          <dl className="counts">
            {rows.map(([name, value, meaning]) => (
              <div key={name}><dt>{name}{meaning && <span>{meaning}</span>}</dt><dd>{value.toLocaleString(locale())}</dd></div>
            ))}
          </dl>
          <h2>{t("How far rooms get")}</h2>
          <p>{t("Counted by our own server for the last 30 days, one per room. No names, addresses or numbers.")}</p>
          <dl className="counts">
            {steps.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value.toLocaleString(locale())}</dd></div>)}
          </dl>
          <p className="hint">{t("Updated")} {new Date(counts.updated_at).toLocaleString(locale())}</p>
        </>
      ))}
    </Screen>
  );
}
