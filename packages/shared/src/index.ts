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
export const LANGS = ["en", "de", "es", "fr", "it", "pt", "ru", "ar", "hi", "id", "zh", "ja", "ko"] as const;
export type Lang = (typeof LANGS)[number];
/** For Intl. Arabic keeps 0-9, so an amount reads the same on both sides of a deal. */
export const localeTag = (lang: Lang) => ({ pt: "pt-BR", ar: "ar-u-nu-latn" } as Partial<Record<Lang, string>>)[lang] ?? lang;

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
  /** Someone has the second seat. */
  taken: boolean;
  expired: boolean;
}
/** Counted by our own server for the last 30 days, one per room. */
export interface Funnel {
  opened: number;
  signed_in: number;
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
  /** Finished tries where the player wrote to Echo, and how many of those got her exact floor. Counted by our server. */
  echo_tries: number;
  echo_leaks: number;
  funnel: Funnel;
}
/** One line of "My rooms". The state is the last one our server saw. */
export interface MyRoom {
  id: string;
  title: string;
  role: Role;
  state: RoomState;
  created_at: number;
  expires_at: number | null;
}
export interface ChatLine {
  role: "user" | "assistant";
  text: string;
}
/** One row of docs/seasons.md. The seed is null until the season ends. */
export interface Season {
  season: number;
  opened: string;
  hash: string;
  seed: string | null;
}
/** Why someone stopped at the invite. Fixed choices, so nobody can type a number into one. */
export const STOP_REASONS = ["no_trust", "confusing", "no_account", "not_now", "wrong_person"] as const;
export type StopReason = (typeof STOP_REASONS)[number];

/** One spelling for look-alike digits, without invisible characters that could split a number. */
const plain = (text: string) => text.normalize("NFKC").replace(/\p{Cf}/gu, "");
/** Money and number words of every language the app offers, so "5 mil" is caught like "5 thousand". */
const MONEY = "usd|eur|gbp|chf|cad|aud|jpy|tl|dollars?|bucks|euros?|pounds?|quid|liras?|francs?|yen|dólar(?:es)?|dollari|libras?|sterline|reais|руб\\p{L}*|доллар\\p{L}*|евро|دولار\\p{L}*|يورو|ريال|درهم|جنيه|रुपये|रुपए|डॉलर|यूरो|rupiah|dolar";
const SCALE = "k|try|grand|thousand|millions?|bin|milyon|mil|mill[oó]n(?:es)?|milh(?:ão|ões)|mille|mila|milion[ei]|tausend|tsd|mio|million(?:en)?|тыс\\p{L}*|млн|миллион\\p{L}*|ألف|ألفا|آلاف|الف|الاف|مليون|ملايين|हज़ार|हजार|लाख|करोड़|ribu|rb|juta|jt";
/** Written without spaces, so nothing marks where the word ends. */
const CJK = "[百千万萬亿億元円圆圓块塊백천만억원]|美元|欧元|歐元|英镑|ドル|ユーロ|ポンド|달러|유로|파운드";
const END = "(?![\\p{L}\\p{M}])";
const AMOUNT = [
  /\p{Nd}[\p{Nd}.,'\s]*\p{Nd}|\p{Sc}\s*\p{Nd}|\p{Nd}\s*\p{Sc}/u,
  // Normalised like the text, or accents and Hindi dots would not match.
  new RegExp(`\\p{Nd}\\s*(?:(?:${SCALE}|${MONEY})${END}|${CJK})|\\p{Nd}[mк]${END}|(?<![\\p{L}\\p{M}])(?:${MONEY})\\s*\\p{Nd}`.normalize("NFKC"), "iu"),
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
  return plain(text).replace(/\p{Sc}?\s*\p{Nd}[\p{Nd}.,']*(?:\s*\p{Nd}[\p{Nd}.,']*)*\s*(?:k\b)?/giu, " [number] ").replace(/\s+/g, " ").trim();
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
export const feedbackBody = z.strictObject({ reason: z.enum(STOP_REASONS) });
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
  return new Intl.NumberFormat(localeTag(lang), {
    style: "currency",
    currency,
    minimumFractionDigits: minor % 10 ** digits === 0 ? 0 : digits,
  }).format(minor / 10 ** digits);
}

/** The decimal and thousands marks of a language: "." and "," in English, "," and "." in German. */
export function separators(lang: Lang): { decimal: string; group: string } {
  const parts = new Intl.NumberFormat(localeTag(lang)).formatToParts(1234567.5);
  const find = (type: string, fallback: string) => parts.find((p) => p.type === type)?.value ?? fallback;
  return { decimal: find("decimal", "."), group: find("group", ",") };
}

/** Arabic, Persian, Hindi and full-width digits and marks to the ones used here. */
export const plainDigits = (text: string) =>
  text.normalize("NFKC").replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) & 0xf))
    .replace(/[\u0966-\u096f]/g, (c) => String(c.charCodeAt(0) - 0x966)).replaceAll("\u066b", ".").replaceAll("\u066c", ",");

/**
 * "1,250.50" to 125050 without floats; in German, "1.250,50". Returns null for anything
 * unclear, so a separator from the other language is refused, never misread.
 */
export function parseMinor(text: string, currency: string, lang: Lang = "en"): number | null {
  const digits = decimals(currency);
  const { decimal, group } = separators(lang);
  const spaced = /\s/.test(group);
  const plainText = Array.from(plainDigits(text).trim(), (c) => (c === decimal ? "." : c === group || (spaced && /\s/.test(c)) ? "," : /[.,]/.test(c) ? "?" : c)).join("");
  // Hindi groups by two after the first thousand: 12,50,000.
  const whole = lang === "hi" ? /^(\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/ : /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/;
  const match = whole.exec(plainText);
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
