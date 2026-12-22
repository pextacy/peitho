import { useId, useRef, useState, type FormEvent } from "react";
import { errorCode, parseMinor, type Extra, type Role, type RoomStatus } from "@peitho/shared";
import { explain } from "../copy";
import { lang, money, t } from "../i18n";
import { perUnit } from "../terms";
import { WaxSeal } from "../ui/Slips";
import { call, randomHex } from "./contract";
import type { Session } from "./session";

const DAY_MS = 86_400_000;
type ExtraLimits = Partial<Record<Extra, number>>;

/** A calendar day as a day number, or a count of days. Null if it can't be read. */
function readExtra(extra: Extra, text: string): number | null {
  if (extra === "work_days") return /^\d{1,4}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) / DAY_MS : NaN;
  return Number.isInteger(day) && day >= 1 && day <= 100_000 ? day : null;
}
function extraLabel(extra: Extra, role: Role): string {
  if (extra === "start_day") return role === "seller" ? t("The earliest day you can start") : t("The latest start you'd accept");
  return role === "seller" ? t("The most days of work you'd include") : t("The fewest days of work you need");
}

/**
 * The only component that handles a limit. Limits stay in the input elements:
 * they are never put in React state, storage, a URL or a request to our server.
 */
function NumberForm(props: {
  label: string;
  hint: string;
  currency: string;
  button: string;
  extras?: { role: Role; list: Extra[] };
  /** Sends the number, then returns what to do once it has been cleared from the page. */
  onNumber: (minor: number, extras: ExtraLimits) => Promise<() => Promise<void>>;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const field = input.current;
    if (!field || busy) return;
    const minor = parseMinor(field.value, props.currency, lang());
    if (minor === null) {
      setProblem(t("Enter one amount in {currency}, such as {example}.", { currency: props.currency, example: money(125000, props.currency).replace(/[^\d.,]/g, "") }));
      return;
    }
    const form = field.form!;
    const limits: ExtraLimits = {};
    for (const extra of props.extras?.list ?? []) {
      const value = readExtra(extra, (form.elements.namedItem(extra) as HTMLInputElement).value);
      if (value === null) {
        setProblem(extra === "start_day" ? t("Pick a start date.") : t("Enter a whole number of days, such as 5."));
        return;
      }
      limits[extra] = value;
    }
    setProblem("");
    setBusy(true);
    try {
      const next = await props.onNumber(minor, limits);
      form.reset();
      await next();
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="seal-form" onSubmit={(e) => void submit(e)} autoComplete="off">
      <label htmlFor={id}>{props.label}</label>
      <p className="hint" id={`${id}-hint`}>{props.hint}</p>
      <div className="money">
        <span aria-hidden="true">{props.currency}</span>
        <input
          ref={input} id={id} inputMode="decimal" autoComplete="off" autoCorrect="off" spellCheck={false}
          data-1p-ignore data-lpignore="true" aria-describedby={`${id}-hint ${id}-problem`} aria-invalid={problem !== ""} required
        />
      </div>
      {props.extras?.list.map((extra) => (
        <div key={extra} className="extra">
          <label htmlFor={`${id}-${extra}`}>{extraLabel(extra, props.extras!.role)}</label>
          <input
            id={`${id}-${extra}`} name={extra} type={extra === "start_day" ? "date" : "text"} inputMode={extra === "work_days" ? "numeric" : undefined}
            autoComplete="off" data-1p-ignore data-lpignore="true" aria-describedby={`${id}-problem`} required
          />
        </div>
      ))}
      <p className="problem" id={`${id}-problem`} role="alert">{problem}</p>
      <button className="press" disabled={busy}>
        <WaxSeal small /> {busy ? t("Sealing…") : props.button}
      </button>
    </form>
  );
}

export function SealForm(props: { session: Session; roomId: string; status: RoomStatus; onSealed: () => Promise<void> }) {
  const { session, roomId, status } = props;
  const per = perUnit(status.unit);
  return (
    <NumberForm
      label={status.role === "seller" ? t("The least you'd accept, {per}", { per }) : t("The most you'd pay, {per}", { per })}
      hint={t("It goes encrypted from this page to the enclave. The agent cannot see your number, and neither can the other side.")}
      currency={status.currency}
      button={t("Seal my number")}
      extras={{ role: status.role, list: status.extras }}
      onNumber={async (amount, extras) => {
        await call(session, "seal", { room_id: roomId, round: status.round, amount, ...extras, nonce: randomHex(32) });
        return props.onSealed;
      }}
    />
  );
}

export interface OfferResult {
  floor: number;
  accepted: boolean;
  distance: number;
}
export function OfferForm(props: { session: Session; attemptId: string; onResult: (r: OfferResult) => Promise<void>; onSpent: () => void }) {
  return (
    <NumberForm
      label={t("Your one offer to Peitho")}
      hint={t("The enclave compares it with the sealed floor, then shows you both. The closer you get, the better.")}
      currency="USD"
      button={t("Seal my offer")}
      onNumber={async (amount) => {
        try {
          const result = await call<OfferResult>(props.session, "challenge-offer", { attempt_id: props.attemptId, amount });
          props.onSpent();
          return () => props.onResult(result);
        } catch (e) {
          if (["attempt_used", "season_closed", "not_ready"].includes(errorCode(e) ?? "")) props.onSpent();
          throw e;
        }
      }}
    />
  );
}
