import type { ReactNode } from "react";
import { t } from "../i18n";

export type SlipState = "empty" | "sealed" | "deleted";
export const WORDS: Record<SlipState, string> = { empty: "Not sealed yet", sealed: "Sealed", deleted: "Deleted" };

interface Side {
  who: string;
  detail: string;
  state: SlipState;
}

function Slip({ who, detail, state }: Side) {
  return (
    <div className="slip">
      <div>
        <strong>{who}</strong>
        <span>{detail}</span>
      </div>
      <div className="slip-state">
        {state === "sealed" && <i className="bar" aria-hidden="true" />}
        <em>{t(WORDS[state])}</em>
      </div>
    </div>
  );
}

/** Both sides and the one answer. A sealed number is a black bar, the same width for everyone, so it hints at nothing. */
export function Slips(props: { you: Side; them: Side; answer?: "overlap" | "apart" | undefined; children?: ReactNode }) {
  return (
    <div className="table">
      <Slip {...props.you} />
      <Slip {...props.them} />
      <div className={`answer ${props.answer ?? "waiting"}`} role="status">{props.children}</div>
    </div>
  );
}
