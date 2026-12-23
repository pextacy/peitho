import { useCallback, useEffect, useState } from "react";
import { explain } from "../copy";
import { locale, t } from "../i18n";
import { brokerPermission, grantBroker, revokeBroker } from "../t3n/contract";
import { Link } from "../router";
import { READ_COST, alive, ensureStep, useSession, type Session } from "../t3n/session";
import { day } from "../terms";
import { Action } from "../ui/Action";
import { Screen } from "../ui/Screen";
import { SignInScreen } from "../ui/SignInScreen";

export function Account() {
  const session = useSession();
  if (!session) return <SignInScreen why={t("Your permissions can only be read and changed in a secure session.")} />;
  return (
    <Screen title={t("Account")}>
      <Details session={session} />
    </Screen>
  );
}

function Details({ session }: { session: Session }) {
  const [until, setUntil] = useState<number | null | undefined>(undefined);
  const [credits, setCredits] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    const { available } = await alive(session, session.client.getBalance());
    setCredits(available / 1_000_000);
    // Even reading the permission costs credits, and a new account has none.
    if (available >= READ_COST) setUntil(await brokerPermission(session));
    setProblem("");
  }, [session]);
  useEffect(() => {
    load().catch((e: unknown) => setProblem(explain(e)));
  }, [load]);

  const short = credits !== null && credits * 1_000_000 < READ_COST;
  return (
    <>
      <p className="hint">{t("Your account's public ID on Terminal 3:")}</p>
      <p className="code">{session.did}</p>
      {credits !== null && <p>{t("Test credits left: {n}", { n: Math.floor(credits).toLocaleString(locale()) })}</p>}
      <p className="problem" role="alert">{problem}</p>
      <h2>{t("The broker's permission")}</h2>
      {until === undefined && !problem && !short && <p role="status">{t("Loading…")}</p>}
      {until === undefined && short && (
        <>
          <p role="status">{t("There aren't enough test credits to read the permission. New accounts get credits with their first room.")}</p>
          <Link className="button" href="/new">{t("Open a deal room")}</Link>
        </>
      )}
      {until !== undefined && (
        <>
          <p role="status">
            {until === null ? t("The broker has no permission from you.")
              : until === Infinity ? t("The broker can check your rooms for a match.")
              : t("The broker can check your rooms for a match until {date}.", { date: day(until) })}{" "}
            {t("It can never see, seal or withdraw a number.")}
          </p>
          <Action quiet busy={t("Saving…")} run={async () => { await ensureStep(session); await grantBroker(session); await load(); }}>
            {until === null ? t("Allow it for 14 days") : t("Extend to 14 days from now")}
          </Action>
          {until !== null && (
            <>
              <p className="hint">{t("Without it, answers don't arrive by themselves: you have to open the room and check.")}</p>
              <Action quiet busy={t("Saving…")} run={async () => { await ensureStep(session); await revokeBroker(session); await load(); }}>{t("Take the permission back")}</Action>
            </>
          )}
        </>
      )}
    </>
  );
}
