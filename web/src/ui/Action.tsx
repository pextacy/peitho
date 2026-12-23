import { useState, type ReactNode } from "react";
import { explain } from "../copy";
import { t } from "../i18n";

/** A button that shows its own progress and failure. */
export function Action(props: { run: () => Promise<unknown>; busy: string; slow?: string; quiet?: boolean; text?: boolean; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function click() {
    setBusy(true);
    setProblem("");
    try {
      await props.run();
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className={props.text ? "text" : props.quiet ? "quiet" : ""} disabled={busy} onClick={() => void click()}>
        {busy ? props.busy : props.children}
      </button>
      {busy && props.slow && <p className="hint" role="status">{props.slow}</p>}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </>
  );
}

/** Opens the phone's share sheet, or copies where there is none. */
export function Share({ text, url, label, quiet = false }: { text?: string; url?: string; label: string; quiet?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [byHand, setByHand] = useState("");
  async function share() {
    const data = { ...(text ? { text } : {}), ...(url ? { url } : {}) };
    if (navigator.canShare?.(data) && matchMedia("(pointer: coarse)").matches) {
      await navigator.share(data).catch(() => undefined);
      return;
    }
    const all = [text, url].filter(Boolean).join(" ");
    try {
      await navigator.clipboard.writeText(all);
    } catch {
      // Browsers inside chat apps often block this, and the link must still be reachable.
      return setByHand(all);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }
  return (
    <>
      <Action quiet={quiet} run={share} busy={t("Opening…")}>{copied ? t("Copied") : label}</Action>
      {byHand && <div role="status"><p className="hint">{t("Your browser blocked copying. Select this and copy it yourself:")}</p><p className="code by-hand">{byHand}</p></div>}
    </>
  );
}
