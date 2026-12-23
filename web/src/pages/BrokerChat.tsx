import { useEffect, useState, type FormEvent } from "react";
import { mentionsAmount, removeAmounts, type ChatLine, type RoomStatus } from "@peitho/shared";
import { api, getConfig } from "../api";
import { explain } from "../copy";
import { lang, t } from "../i18n";
import { Action, Share } from "../ui/Action";
import { ModelPicker, useModels } from "../ui/ModelPicker";

interface Line {
  from: "you" | "broker";
  text: string;
}

export function BrokerChat({ roomId, status }: { roomId: string; status: RoomStatus }) {
  const picker = useModels();
  const [on, setOn] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [warn, setWarn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [draft, setDraft] = useState("");

  useEffect(() => {
    getConfig().then((c) => setOn(c.chat), () => undefined);
  }, []);
  useEffect(() => {
    api<{ lines: ChatLine[] }>(`/rooms/${roomId}/chat`).then(({ lines: old }) => {
      // Not over a message sent while this was loading.
      setLines((now) => (now.length ? now : old.map((l) => ({ from: l.role === "user" ? "you" : "broker", text: l.text }))));
    }, () => undefined);
  }, [roomId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    // A limit typed here would reach our server, so nothing that looks like a price is sent.
    if (mentionsAmount(message)) return setWarn(true);
    setWarn(false);
    setBusy(true);
    setProblem("");
    try {
      const { reply } = await api<{ reply: string }>("/broker/chat", { room_id: roomId, message, ...(picker.model ? { model: picker.model } : {}) });
      setLines((all) => [...all, { from: "you", text: message }, { from: "broker", text: reply }]);
      setText("");
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {status.results.length > 0 && (
        <section>
          <h2>{t("Next step")}</h2>
          {draft ? (
            <>
              <blockquote>{draft}</blockquote>
              <Share text={draft} label={t("Share this message")} />
            </>
          ) : (
            <Action busy={t("Writing…")} run={async () => setDraft((await api<{ reply: string }>("/broker/draft", { room_id: roomId, lang: lang() })).reply)}>
              {t("Draft a message to the other side")}
            </Action>
          )}
        </section>
      )}
      {on && (
        <section>
          <h2>{t("Ask the broker")}</h2>
          <p className="note">{t("Your questions go to an AI provider and stay on our server for 7 days.")}</p>
          <ol className="chat" aria-live="polite">
            {lines.map((l, i) => <li key={i} className={l.from}><span className="sr">{l.from === "you" ? t("You") : t("Broker")}: </span>{l.text}</li>)}
          </ol>
          <form onSubmit={(e) => void send(e)}>
            <ModelPicker {...picker} />
            <label htmlFor="ask">{t("Your question")}</label>
            <input id="ask" value={text} maxLength={500} onChange={(e) => { setText(e.target.value); setWarn(false); }} />
            {warn && (
              <div className="note" role="alert">
                <p>{t("That looks like a price. The broker must not know your number, so this wasn't sent.")}</p>
                <button type="button" className="quiet" onClick={() => { setText(removeAmounts(text)); setWarn(false); }}>{t("Remove the number")}</button>
              </div>
            )}
            <p className="problem" role="alert">{problem}</p>
            <button disabled={busy}>{busy ? t("Asking…") : t("Ask")}</button>
          </form>
          {lines.length > 0 && !busy && (
            <Action quiet busy={t("Deleting…")} run={async () => { await api(`/rooms/${roomId}/chat/clear`, {}); setLines([]); }}>{t("Delete this chat")}</Action>
          )}
        </section>
      )}
    </>
  );
}
