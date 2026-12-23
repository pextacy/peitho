import { errorCode } from "@peitho/shared";
import { ApiError } from "./api";
import { t } from "./i18n";

export const TEXT: Record<string, string> = {
  // contract
  bad_invite: "This invite link doesn't match the room. Ask for a new link.",
  role_taken: "Two people are already in this room. Ask for a room of your own.",
  room_expired: "This room has expired. Open a new one. You can still withdraw a sealed number.",
  room_not_found: "There is no room at this link. Check that you copied all of it.",
  already_sealed: "You have already sealed a number. Withdraw it first to change it.",
  nothing_sealed: "There is nothing to withdraw. The answer may already be in.",
  wrong_round: "A new round has started. Reload the page and seal again.",
  rounds_exhausted: "This room is finished. Open a new one to try again.",
  not_party: "You are not in this room. Open it from the invite link you were sent.",
  attempt_used: "You have played today. Come back tomorrow for another try.",
  season_closed: "The challenge isn't open right now.",
  // server
  sign_in: "Sign in again to continue.",
  offline: "You seem to be offline. Check your connection and try again.",
  slow_down: "That was too many tries. Wait a minute, then try again.",
  sponsorship_closed: "We can't cover new accounts right now. Try again later.",
  sponsorship_capped: "We've reached today's limit for new accounts. Try again tomorrow.",
  insufficient_credit: "Your test credits have run out, so this step can't run.",
  sponsorship_failed: "We couldn't set up your account. Try again in a few minutes.",
  broker_unavailable: "The broker is offline. Try again later.",
  broker_failed: "The broker couldn't reach this room. Check that you opened the full invite link, then try again.",
  chat_unavailable: "Chat is offline right now.",
  no_messages_left: "You have used all your messages with this agent.",
  invalid_input: "Something in that form isn't valid. Check it and try again.",
  platform_not_found: "The site that sent you here is no longer connected. Open a room without its link.",
  room_in_use: "Someone is still using this room, or a number is sealed in it. Withdraw it first, or wait for the answer.",
  not_configured: "Peitho isn't connected to the network yet. Try again later.",
};

/** Turns any failure into one sentence. Unknown causes are not shown, so nothing private leaks to the screen. */
export function explain(e: unknown): string {
  const wait = (e as { retryAfterSecs?: unknown } | null)?.retryAfterSecs;
  if (typeof wait === "number") return t("Too many codes were sent. Try again in {n} seconds.", { n: Math.max(1, Math.ceil(wait)) });
  const text = e instanceof Error ? e.message : "";
  const code = e instanceof ApiError ? e.code : (errorCode(e) ?? text);
  if (TEXT[code]) return t(TEXT[code]);
  if (/otp|code/i.test(text) && /invalid|expired|failed|incorrect/i.test(text)) return t("That code didn't work. Start again to get a new one.");
  if (/session/i.test(text)) return t("Your secure session ended. Reload the page and sign in again.");
  return t("That didn't work. Try again, and reload the page if it keeps happening.");
}
