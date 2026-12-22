import type { ReactNode } from "react";
import { t } from "../i18n";

/** The wax seal, stamped with a capital pi for Peitho. */
export function WaxSeal({ small = false }: { small?: boolean }) {
  return (
    <svg className={small ? "wax small" : "wax"} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M33 3c7-1 10 4 15 7s11 5 12 12-2 10-2 16 1 12-5 16-10 3-15 5-10 4-16 1-6-6-11-10S2 44 3 36s5-9 6-15S11 9 18 7s8-3 15-4Z" />
      <circle cx="32" cy="32" r="20" />
      <text x="32" y="41" textAnchor="middle">Π</text>
    </svg>
  );
}

export type SlipState = "empty" | "sealed" | "deleted";
export const WORDS: Record<SlipState, string> = { empty: "Not sealed yet", sealed: "Sealed", deleted: "Deleted" };

function Slip({ who, detail, state }: { who: string; detail: string; state: SlipState }) {
  return (
    <div className={`slip ${state}`}>
      <strong>{who}</strong>
      <span>{detail}</span>
      <div className="slip-mark">{state === "sealed" && <WaxSeal />}</div>
      <em>{t(WORDS[state])}</em>
    </div>
  );
}

/** Two sealed slips and the one answer between them. */
export function Slips(props: {
  left: { who: string; detail: string; state: SlipState };
  right: { who: string; detail: string; state: SlipState };
  answer?: "overlap" | "apart" | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="table">
      <Slip {...props.left} />
      <Slip {...props.right} />
      <div className={`answer ${props.answer ?? "waiting"}`} role="status">
        {props.children}
      </div>
    </div>
  );
}
