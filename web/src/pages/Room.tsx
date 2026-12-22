import { useCallback, useEffect, useState, type ReactNode } from "react";
import { MAX_ROUNDS, errorCode, type PublicTerms, type RoomStatus } from "@peitho/shared";
import { ApiError, api } from "../api";
import { explain } from "../copy";
import { money, t } from "../i18n";
import { forgetInvite, inviteLink, takeInviteFromUrl } from "../invites";
import { Link } from "../router";
import { evaluate, grantBroker, joinRoom, readStatus, withdraw } from "../t3n/contract";
import { SealForm } from "../t3n/SealForm";
import { ROOM_COST, ensureCredits, useSession } from "../t3n/session";
import { extraName, perUnit } from "../terms";
import { Action, Share } from "../ui/Action";
import { SignIn } from "../ui/SignIn";
import { Slips, type SlipState } from "../ui/Slips";
import { BrokerChat } from "./BrokerChat";

const POLL_MS = 5_000;
const done = (s: RoomStatus) => s.state === "settled" || s.state === "closed";

export function Room({ roomId }: { roomId: string }) {
  const session = useSession();
  const [secret] = useState(() => takeInviteFromUrl(roomId));
  const [terms, setTerms] = useState<PublicTerms | null>(null);
  const [status, setStatus] = useState<RoomStatus | null>(null);
  const [looked, setLooked] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    api<PublicTerms>(`/rooms/${roomId}`).then(setTerms, (e: unknown) => setProblem(explain(e)));
  }, [roomId]);

  // Someone already in the room can read the answer without a new secure session.
  useEffect(() => {
    const path = `/rooms/${roomId}`;
    api<RoomStatus>(`${path}/state`)
      .then(async (seen) => {
        setStatus(seen);
        // The saved answer can be old if the last page closed early, so look once more.
        if (!done(seen)) setStatus(await api<RoomStatus>(`${path}/nudge`, {}));
      })
      .catch((e: unknown) => {
        // Signed out, or signed in as someone else: don't leave the last person's view up.
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setStatus(null);
      })
      .finally(() => setLooked(true));
  }, [roomId, session]);

  const waiting = status !== null && !done(status) && status.state !== "expired";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") api<RoomStatus>(`/rooms/${roomId}/state`).then(setStatus, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [roomId, waiting]);

  useEffect(() => {
    if (status && done(status)) forgetInvite(roomId);
  }, [roomId, status]);

  /** Asks the broker to look now. If it can't, this user's own session asks instead. */
  const refresh = useCallback(async () => {
    try {
      setStatus(await api<RoomStatus>(`/rooms/${roomId}/nudge`, {}));
    } catch (e) {
      if (!session) throw e;
      let own = await readStatus(session, roomId);
      if (own.state === "ready") {
        await evaluate(session, roomId);
        own = await readStatus(session, roomId);
      }
      setStatus(own);
    }
  }, [roomId, session]);

  /** The enclave has the number, so say so even if the next check fails. */
  async function sealed() {
    setStatus((s) => s && { ...s, sealed: { ...s.sealed, you: true } });
    await refresh();
  }

  async function enter() {
    if (!session) return;
    await ensureCredits(session, ROOM_COST);
    if (secret) {
      await joinRoom(session, roomId, secret).catch((e: unknown) => {
        // Already in: they are coming back on a new page.
        if (errorCode(e) !== "same_party") throw e;
      });
    }
    await grantBroker(session);
    await refresh();
  }

  if (problem) {
    return (
      <section>
        <h1>{t("This room can't be opened")}</h1>
        <p>{problem}</p>
        <Link className="button" href="/new">{t("Open a deal room")}</Link>
      </section>
    );
  }
  if (!terms || !looked) return <p role="status">{t("Opening the room…")}</p>;

  const heading = (
    <header className="room-head">
      <h1>{terms.title}</h1>
      <p>
        {t("Priced in {currency}, {per}.", { currency: terms.currency, per: perUnit(terms.unit) })}{" "}
        {terms.mode === "signal"
          ? t("You both learn whether your ranges overlap, and nothing else.")
          : t("If your ranges overlap, you both see a random price that suits you both, in steps of {step}.", { step: money(terms.step, terms.currency) })}
      </p>
      {terms.extras.length > 0 && (
        <p>{t("You also compare: {list}.", { list: terms.extras.map(extraName).join(", ") })} {t("You get one answer for everything together. If it's no, it doesn't say which part didn't fit.")}</p>
      )}
      {terms.platform && <p>{t("{name} can read this room's status and answer. It never sees your number.", { name: terms.platform })}</p>}
    </header>
  );

  if (!status) {
    return (
      <>
        {heading}
        <section>
          <p>
            {terms.creator_role === "seller"
              ? t("The seller invited you to compare prices privately. You're the buyer.")
              : t("The buyer invited you to compare prices privately. You're the seller.")}{" "}
            {t("You each seal one number. Nobody sees the other's, and both are deleted when the answer comes back.")}
          </p>
          <TestnetNote />
          {!session ? (
            <SignIn why={t("You need an account so only you can seal your side.")} />
          ) : (
            <>
              <h2>{t("Let the broker check for a match")}</h2>
              <p>{t("It can ask the enclave whether your ranges overlap, for 14 days. It cannot see your number, seal one or change one.")}</p>
              <Action run={enter} busy={t("Joining the room…")}>{t("Allow and join")}</Action>
            </>
          )}
        </section>
      </>
    );
  }

  const last = status.results.at(-1);
  const newRound = last !== undefined && !done(status) && (status.sealed.you || status.sealed.them);
  const showAnswer = last !== undefined && !newRound;
  const slip = (sealed: boolean): SlipState => (sealed ? "sealed" : showAnswer ? "deleted" : "empty");
  const them = status.role === "seller" ? t("Buyer") : t("Seller");

  return (
    <>
      {heading}
      <Slips
        left={{ who: t("You"), detail: status.role === "seller" ? t("the least you'd accept") : t("the most you'd pay"), state: slip(status.sealed.you) }}
        right={{ who: them, detail: status.role === "seller" ? t("the most they'd pay") : t("the least they'd accept"), state: slip(status.sealed.them) }}
        answer={showAnswer ? (last.overlap ? "overlap" : "apart") : undefined}
      >
        <Answer status={status} show={showAnswer} />
      </Slips>

      {!done(status) && status.state !== "expired" && !status.sealed.you && (
        <section>
          {last && <h2>{t("Round {round} of {max}", { round: status.round, max: MAX_ROUNDS })}</h2>}
          <TestnetNote />
          {session ? (
            <SealForm session={session} roomId={roomId} status={status} onSealed={sealed} />
          ) : (
            <SignIn why={t("Your secure session ended when the page closed.")} />
          )}
        </section>
      )}

      {status.state === "open" && secret && (
        <section>
          <h2>{t("Send the link to the other side")}</h2>
          <p>{t("It works for one person. Whoever opens it first takes the seat.")}</p>
          <Share url={inviteLink(roomId, secret)} label={t("Share the invite link")} />
        </section>
      )}

      {status.sealed.you && !done(status) && (
        <section>
          <p>{t("Changed your mind? You can take your number back until the answer is in.")}</p>
          {session ? (
            <Action quiet busy={t("Withdrawing…")} run={async () => { await withdraw(session, roomId); await refresh(); }}>{t("Withdraw my number")}</Action>
          ) : (
            <SignIn why={t("Sign in again to withdraw your number.")} />
          )}
        </section>
      )}

      {!done(status) && status.state !== "expired" && <Action quiet run={refresh} busy={t("Checking…")}>{t("Check now")}</Action>}
      <BrokerChat roomId={roomId} status={status} />
      {status.role === terms.creator_role && <AssistantCode roomId={roomId} />}
    </>
  );
}

function Answer({ status, show }: { status: RoomStatus; show: boolean }): ReactNode {
  const last = status.results.at(-1);
  if (show && last?.overlap) {
    return (
      <>
        <strong>{t("Your ranges overlap.")}</strong>{" "}
        {last.price !== null
          ? <>{t("The price drawn:")} <b className="price">{money(last.price, status.currency)}</b>.</>
          : status.mode === "fair_draw" ? t("No price on your step size fits between them, so agree one yourselves.") : t("There's a deal to be made.")}
      </>
    );
  }
  if (show) {
    return (
      <>
        <strong>{t("Your ranges don't overlap.")}</strong>{" "}
        {status.state === "closed" ? t("That was the last round.") : t("You can both seal again. Each round tells you both a little more.")}
      </>
    );
  }
  if (status.state === "expired") return t("This room has expired. Open a new one to try again.");
  if (status.sealed.you && status.sealed.them) return t("Both sealed. Checking for a match…");
  if (status.sealed.you) return t("Your number is sealed. Waiting for the other side.");
  if (status.sealed.them) return t("The other side has sealed. It's your turn.");
  return t("The answer appears here once you have both sealed.");
}

const TestnetNote = () => (
  <p className="note">
    {t("This is a test build on Terminal 3's test network. Don't rely on it for a number that would hurt you if it got out.")}
  </p>
);

function AssistantCode({ roomId }: { roomId: string }) {
  const [code, setCode] = useState("");
  return (
    <details>
      <summary>{t("Let your own AI assistant follow this room")}</summary>
      <p>{t("This code lets it read the status and the answer. It can't see or seal a number. A new code replaces the old one.")}</p>
      {code ? <Share text={t("Room {roomId}, access code {code}", { roomId, code })} label={t("Copy the room and code")} /> : (
        <Action quiet busy={t("Making a code…")} run={async () => setCode((await api<{ code: string }>(`/rooms/${roomId}/agent-code`, {})).code)}>{t("Make a code")}</Action>
      )}
    </details>
  );
}
