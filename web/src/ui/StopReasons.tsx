import { useState } from "react";
import { STOP_REASONS, type StopReason } from "@peitho/shared";
import { api } from "../api";
import { explain } from "../copy";
import { t } from "../i18n";

function label(reason: StopReason): string {
  switch (reason) {
    case "no_trust": return t("I don't trust it with my number");
    case "confusing": return t("I don't understand what happens");
    case "no_account": return t("I don't want to sign in");
    case "not_now": return t("Not now");
    case "wrong_person": return t("This isn't for me");
  }
}

/** Fixed choices and no text field, so nobody can type a limit here. Works without an account. */
export function StopReasons({ roomId }: { roomId: string }) {
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState("");
  async function send(reason: StopReason) {
    try {
      await api(`/rooms/${roomId}/feedback`, { reason });
      setSent(true);
    } catch (e) {
      setProblem(explain(e));
    }
  }
  return (
    <details>
      <summary>{t("Not going to do this? Tell us why")}</summary>
      {sent ? <p role="status">{t("Thank you. We don't tell the other person.")}</p> : (
        <>
          <p>{t("One tap, no name. We count the answers to fix what stops people.")}</p>
          {STOP_REASONS.map((r) => <button key={r} type="button" className="quiet" onClick={() => void send(r)}>{label(r)}</button>)}
          <p className="problem" role="alert">{problem}</p>
        </>
      )}
    </details>
  );
}
