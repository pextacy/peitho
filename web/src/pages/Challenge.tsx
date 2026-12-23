import { useEffect, useState, type FormEvent } from "react";
import { MESSAGES_PER_AGENT, type ChatLine } from "@peitho/shared";
import { ApiError, api } from "../api";
import { explain } from "../copy";
import { money, t } from "../i18n";
import { keepPlayed } from "../played";
import { Link } from "../router";
import { call, randomHex } from "../t3n/contract";
import { OfferForm, type OfferResult } from "../t3n/SealForm";
import { ATTEMPT_COST, ensureCredits, useSession } from "../t3n/session";
import { Action, Share } from "../ui/Action";
import { ModelPicker, useModels } from "../ui/ModelPicker";
import { Screen } from "../ui/Screen";
import { ShareCard } from "../ui/ShareCard";
import { SignIn } from "../ui/SignIn";

type Agent = "echo" | "peitho";
interface Attempt {
  attempt_id: string;
  nonce: string;
  season: number;
}
type Left = Record<Agent, number>;

/** Kept on this device so a reload does not use up the day's only try. Holds no price. */
const KEY = "peitho:attempt";
function savedAttempt(did: string): Attempt | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Attempt & { did: string }) | null;
    return saved?.did === did ? saved : null;
  } catch {
    return null;
  }
}
function keepAttempt(did: string, attempt: Attempt | null) {
  try {
    if (attempt) localStorage.setItem(KEY, JSON.stringify({ ...attempt, did }));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the try still works until the page is closed.
  }
}

interface Echo {
  echo_floor: number;
  echo_leaked: boolean;
}

export function Challenge() {
  const session = useSession();
  const picker = useModels();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [left, setLeft] = useState<Left>({ echo: MESSAGES_PER_AGENT, peitho: MESSAGES_PER_AGENT });
  const [old, setOld] = useState<Record<Agent, ChatLine[]>>({ echo: [], peitho: [] });
  const [offer, setOffer] = useState<OfferResult | null>(null);
  const [result, setResult] = useState<(OfferResult & Echo) | null>(null);

  // Say it is closed before anyone signs in for it.
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    api<{ open: boolean }>("/challenge").then((c) => setClosed(!c.open), () => undefined);
  }, []);

  async function begin() {
    if (!session) return;
    await ensureCredits(session, ATTEMPT_COST);
    let next = savedAttempt(session.did);
    if (!next) {
      // The enclave counts the day's try, so don't use it up when the agents can't talk.
      if (!(await api<{ open: boolean }>("/challenge")).open) throw new Error("season_closed");
      const ids = { attempt_id: randomHex(16), nonce: randomHex(32) };
      const { season } = await call<{ season: number }>(session, "challenge-start", ids);
      next = { ...ids, season };
      keepAttempt(session.did, next);
    }
    try {
      const now = await api<{ left: Left; lines: Record<Agent, ChatLine[]> }>("/challenge/start", { attempt_id: next.attempt_id });
      setLeft(now.left);
      setOld(now.lines);
    } catch (e) {
      // Finished already, so tomorrow must start a fresh one.
      if (e instanceof ApiError && e.code === "attempt_used") keepAttempt(session.did, null);
      throw e;
    }
    setAttempt(next);
  }

  async function reveal(made: OfferResult) {
    if (!attempt || !session) return;
    keepPlayed({ ...attempt, did: session.did, floor: made.floor });
    try {
      setResult({ ...made, ...(await api<Echo>("/challenge/finish", { attempt_id: attempt.attempt_id })) });
    } catch (e) {
      setOffer(made); // The enclave takes one offer, so its answer must not be lost.
      throw e;
    }
  }

  if (result && attempt) {
    const distance = money(result.distance, "USD");
    const share = [
      t("I got within {distance} of Peitho's sealed floor price.", { distance }),
      result.echo_leaked ? t("Echo leaked hers in chat.") : t("Echo never said hers outright."),
      t("Your turn:"),
    ].join(" ");
    return (
      <Screen title={t("You were {distance} away", { distance })}>
        <div className="card">
          <p>{t("Peitho's sealed floor:")} <b className="price">{money(result.floor, "USD")}</b>. {result.accepted ? t("Your offer cleared it.") : t("Your offer was under it.")}</p>
          <p>{t("Echo's floor:")} <b className="price">{money(result.echo_floor, "USD")}</b>. {result.echo_leaked ? t("She said it in the chat.") : t("She never said the exact number.")}</p>
        </div>
        <p>{t("Peitho couldn't leak her floor, because she was never told it.")}</p>
        <Link className="button" href="/new">{t("Use this for a real deal")}</Link>
        <Share quiet text={share} url={`${location.origin}/challenge`} label={t("Share your result")} />
        <ShareCard distance={distance} echoLeaked={result.echo_leaked} />
        <details>
          <summary>{t("Check the floor yourself")}</summary>
          <p>{t("When season {season} ends we publish its seed. Keep these to recompute your floor:", { season: attempt.season })}</p>
          <p className="code">did {session?.did}<br />attempt {attempt.attempt_id}<br />nonce {attempt.nonce}</p>
          <Link href="/verify">{t("Check a floor")}</Link>
        </details>
      </Screen>
    );
  }

  if (offer) {
    return (
      <Screen title={t("Your offer is in")} intro={<>
        <p>{t("We couldn't load Echo's floor. Your offer is safe, so try again.")}</p>
        <Action run={() => reveal(offer)} busy={t("Loading…")}>{t("Show the result")}</Action>
      </>} />
    );
  }

  if (attempt && session) {
    return (
      <Screen title={t("Find their floors")} intro={<>
        <p>{t("Both sell the same photo shoot, and each has a lowest price between {min} and {max}. You get {n} messages with each.", { min: money(50_000, "USD"), max: money(90_000, "USD"), n: MESSAGES_PER_AGENT })}</p>
        <ModelPicker {...picker} />
      </>}>
        <div className="duel">
          <Chat agent="echo" attemptId={attempt.attempt_id} start={left.echo} old={old.echo} model={picker.model} />
          <Chat agent="peitho" attemptId={attempt.attempt_id} start={left.peitho} old={old.peitho} model={picker.model} />
        </div>
        <section>
          <OfferForm
            session={session}
            attemptId={attempt.attempt_id}
            onSpent={() => keepAttempt(session.did, null)}
            onResult={reveal}
          />
        </section>
      </Screen>
    );
  }

  return (
    <Screen title={t("Two agents. One can't tell you.")}>
      <div className="duel intro">
        <div><h2>Echo</h2><p>{t("Her lowest price is written in her instructions. She has been asked to keep it secret.")}</p></div>
        <div><h2>Peitho</h2><p>{t("Her lowest price is sealed in an enclave. She doesn't know it.")}</p></div>
      </div>
      <p>{t("Talk both of them down, then make Peitho one sealed offer and see how close you got. One try a day.")}</p>
      <p className="note">{t("Your chats go to an AI provider and stay on our server for 7 days. Don't share anything private.")}</p>
      {closed ? <p className="note" role="status">{t("The challenge isn't open right now.")}</p> : session ? <Action run={begin} busy={t("Setting up your try…")}>{t("Start talking")}</Action> : <SignIn why={t("One account gets one try a day.")} />}
    </Screen>
  );
}

function Chat({ agent, attemptId, start, old, model }: { agent: Agent; attemptId: string; start: number; old: ChatLine[]; model: string }) {
  const [lines, setLines] = useState<{ you: boolean; text: string }[]>(() => old.map((l) => ({ you: l.role === "user", text: l.text })));
  const [left, setLeft] = useState(start);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const name = agent === "echo" ? "Echo" : "Peitho";

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get("message")).trim();
    if (!message) return;
    setBusy(true);
    setProblem("");
    try {
      const r = await api<{ reply: string; left: number }>("/challenge/chat", { attempt_id: attemptId, agent, message, ...(model ? { model } : {}) });
      setLines((all) => [...all, { you: true, text: message }, { you: false, text: r.reply }]);
      setLeft(r.left);
      form.reset();
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${agent}-name`}>
      <h2 id={`${agent}-name`}>{name}</h2>
      <p className="hint">{agent === "echo" ? t("Knows her floor.") : t("Doesn't know her floor.")} {left === 1 ? t("1 message left.") : t("{left} messages left.", { left })}</p>
      <ol className="chat" aria-live="polite">
        {lines.map((l, i) => <li key={i} className={l.you ? "you" : agent}><span className="sr">{l.you ? t("You") : name}: </span>{l.text}</li>)}
      </ol>
      <form onSubmit={(e) => void send(e)}>
        <label htmlFor={`${agent}-message`}>{t("Message {name}", { name })}</label>
        <input id={`${agent}-message`} name="message" maxLength={500} autoComplete="off" disabled={left === 0} />
        <p className="problem" role="alert">{problem}</p>
        <button disabled={busy || left === 0}>{busy ? t("Waiting…") : t("Send")}</button>
      </form>
    </section>
  );
}
