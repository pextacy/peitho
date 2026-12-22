import { z } from "zod";

/** Public types and validation. There is deliberately no type for a limit here. */

export const ROLES = ["seller", "buyer"] as const;
export const UNITS = ["hour", "day", "month", "total"] as const;
export const MODES = ["signal", "fair_draw"] as const;
export type Role = (typeof ROLES)[number];
export type Unit = (typeof UNITS)[number];
export type Mode = (typeof MODES)[number];
/** Terms compared along with the price. The answer covers all of them at once. */
export const EXTRAS = ["start_day", "work_days"] as const;
export type Extra = (typeof EXTRAS)[number];
export const LANGS = ["en", "tr"] as const;
export type Lang = (typeof LANGS)[number];

export const BROKER_FUNCTIONS = ["evaluate", "status"];
export const MESSAGES_PER_AGENT = 8;
export const MAX_ROUNDS = 3;

const hex = (bytes: number) => z.string().regex(new RegExp(`^[0-9a-f]{${bytes * 2}}$`));
export const roomId = hex(16);
export const didPattern = /^did:t3n:[0-9a-f]{40}$/;

export interface RoundResult {
  round: number;
  overlap: boolean;
  price: number | null;
}
export type RoomState = "open" | "joined" | "ready" | "settled" | "closed" | "expired";
/** The contract's `status` answer. */
export interface RoomStatus {
  state: RoomState;
  role: Role;
  currency: string;
  unit: Unit;
  step: number;
  mode: Mode;
  extras: Extra[];
  round: number;
  sealed: { you: boolean; them: boolean };
  results: RoundResult[];
  expires_at: number;
}
export interface RoomTerms {
  title: string;
  creator_role: Role;
  currency: string;
  unit: Unit;
  step: number;
  mode: Mode;
  extras: Extra[];
}
/** What a guest reads before signing in. */
export interface PublicTerms extends RoomTerms {
  /** The platform that can read the status and the answer, if any. */
  platform: string | null;
}
/** Counted by our own server for the last 30 days, one per room. */
export interface Funnel {
  opened: number;
  joined: number;
  sealed: number;
  answered: number;
}
export interface Traction {
  updated_at: number | null;
  human_dids: number;
  deal_dids: number;
  challenge_dids: number;
  rooms_opened: number;
  rooms_completed: number;
  challenge_attempts: number;
  excluded_dids: number;
  /** Starting credits sent to accounts, in base units (1 credit = 1,000,000). */
  credits_given: number;
  funnel: Funnel;
}

/** One spelling for look-alike digits, without invisible characters that could split a number. */
const plain = (text: string) => text.normalize("NFKC").replace(/\p{Cf}/gu, "");
const MONEY = "usd|eur|gbp|chf|cad|aud|jpy|tl|dollars?|bucks|euros?|pounds?|quid|liras?|francs?|yen";
const AMOUNT = [
  /\p{Nd}[\p{Nd}.,'\s]*\p{Nd}|[$€£₺¥]\s*\p{Nd}|\p{Nd}\s*[$€£₺¥]/u,
  new RegExp(`\\p{Nd}\\s*(?:k|try|grand|thousand|million|bin|milyon|${MONEY})\\b|\\p{Nd}m\\b|\\b(?:${MONEY})\\s*\\p{Nd}`, "iu"),
  /\bTRY\s*\p{Nd}/u, // Capitals only: "try 2 options" is not a price.
];

/**
 * True for anything that could be a price. Digits only: it cannot catch "eighty".
 * Text that matches must not be sent to our server.
 */
export function mentionsAmount(text: string): boolean {
  const t = plain(text);
  return AMOUNT.some((pattern) => pattern.test(t));
}
export function removeAmounts(text: string): string {
  return plain(text).replace(/[$€£₺¥]?\s*\p{Nd}[\p{Nd}.,']*(?:\s*\p{Nd}[\p{Nd}.,']*)*\s*(?:k\b)?/giu, " [number] ").replace(/\s+/g, " ").trim();
}

const title = z
  .string()
  .trim()
  .min(3)
  .max(120)
  .refine((t) => !mentionsAmount(t), "Leave numbers out of the title");

export const platformId = hex(8);
export const platformRef = z.string().regex(/^[\w.-]{1,64}$/);
export const createRoomBody = z.strictObject({
  room_id: roomId,
  title,
  platform: z.strictObject({ id: platformId, ref: platformRef.optional() }).optional(),
});
export const roomBody = z.strictObject({ room_id: roomId });
export const draftBody = z.strictObject({ room_id: roomId, lang: z.enum(LANGS).default("en") });
const model = z.string().max(100).optional();
export const chatBody = z.strictObject({
  room_id: roomId,
  message: z.string().trim().min(1).max(500).refine((t) => !mentionsAmount(t), "Leave numbers out of the chat"),
  model,
});
export const attemptBody = z.strictObject({ attempt_id: roomId });
export const challengeChatBody = z.strictObject({
  attempt_id: roomId,
  agent: z.enum(["echo", "peitho"]),
  message: z.string().trim().min(1).max(500),
  model,
});

const CURRENCIES = ["USD", "EUR", "GBP", "TRY", "CHF", "CAD", "AUD", "JPY"] as const;
export const currencies: readonly string[] = CURRENCIES;

export const decimals = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;

export function formatMoney(minor: number, currency: string, lang: Lang = "en"): string {
  const digits = decimals(currency);
  return new Intl.NumberFormat(lang, {
    style: "currency",
    currency,
    minimumFractionDigits: minor % 10 ** digits === 0 ? 0 : digits,
  }).format(minor / 10 ** digits);
}

/**
 * "1,250.50" to 125050 without floats; in Turkish, "1.250,50". Returns null for anything
 * unclear, so a separator from the other language is refused, never misread.
 */
export function parseMinor(text: string, currency: string, lang: Lang = "en"): number | null {
  const digits = decimals(currency);
  const plainText = lang === "tr" ? text.replace(/[.,]/g, (c) => (c === "." ? "," : ".")) : text;
  const match = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(plainText.trim());
  if (!match) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > digits) return null;
  const minor = Number(match[1]!.replaceAll(",", "") + fraction.padEnd(digits, "0"));
  return Number.isSafeInteger(minor) && minor >= 1 && minor <= 1_000_000_000_000 ? minor : null;
}

/**
 * The stable code of a failed call, such as "bad_invite" or "insufficient_credit".
 * The node takes our `T3N_ERROR[code]` marker out of the text and sends the code as `reason`.
 */
export function errorCode(e: unknown): string | null {
  const reason = (e as { reason?: unknown } | null)?.reason;
  return typeof reason === "string" ? reason.replace(/^contract:/, "") : null;
}
