import { useSyncExternalStore } from "react";
import type { GuestToHostHandlers, T3nClient } from "@terminal3/t3n-sdk";
import { errorCode } from "@peitho/shared";
import { api, whenSignedOut } from "../api";
import { lang } from "../i18n";

/** Our own origin. The server passes these bytes to the T3N node. */
export const baseUrl = () => `${location.origin}/t3n`;
/** Loaded on demand: the SDK is large and the first page does not need it. */
export const sdk = () => import("@terminal3/t3n-sdk");

export interface Session {
  client: T3nClient;
  did: string;
}
let current: Session | null = null;
const listeners = new Set<() => void>();
/** The public ID of whoever signed in here. The proof is a cookie this page can't read. */
const SIGNED_IN = "peitho:signed-in";
let signedIn = false;
try {
  signedIn = localStorage.getItem(SIGNED_IN) !== null;
} catch {
  // Private mode: a reload looks signed out.
}
function remember(did: string | null) {
  signedIn = did !== null;
  try {
    if (did !== null) localStorage.setItem(SIGNED_IN, did);
    else localStorage.removeItem(SIGNED_IN);
  } catch {
    // Known until the page is closed.
  }
}
function set(session: Session | null) {
  current = session;
  remember(session?.did ?? null);
  listeners.forEach((l) => l());
}
/** Tabs share one cookie. If another tab signs out or changes account, this one must not act for the old one. */
globalThis.addEventListener?.("storage", (e) => {
  if (e.key !== SIGNED_IN && e.key !== null) return;
  const did = e.key === null ? null : e.newValue;
  signedIn = did !== null;
  if (current?.did !== did) current = null;
  listeners.forEach((l) => l());
});
/** Kept in memory only. Reloading the page ends it. */
export const useSession = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => current,
  );

/** True after a reload too, when rooms can be read but sealing needs a new secure session. */
export const useSignedIn = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => signedIn,
  );
/** Our server no longer knows this browser, so the header must not say otherwise. */
whenSignedOut(() => {
  if (signedIn) set(null);
});

/**
 * Opens an encrypted session. `fetchTrustedManifest` throws if the node's signed
 * manifest does not verify; it never falls back to an unchecked server.
 */
export async function connect(handlers?: GuestToHostHandlers): Promise<T3nClient> {
  const { T3nClient, fetchTrustedManifest, loadWasmComponent } = await sdk();
  const [trustAnchor, wasmComponent] = await Promise.all([
    fetchTrustedManifest("testnet", { baseUrl: baseUrl() }),
    loadWasmComponent(),
  ]);
  const client = new T3nClient({ baseUrl: baseUrl(), trustAnchor, wasmComponent, ...(handlers ? { handlers } : {}) });
  await client.handshake();
  return client;
}

export async function signInWithEmail(client: T3nClient, email: string, getOtpCode: () => Promise<string>) {
  const { createEmailOtpAuthInput } = await sdk();
  const did = (await client.authenticate(createEmailOtpAuthInput({ email, getOtpCode, locale: lang() }))).value;
  set({ client, did });
}
/** Used by scripts/browser.ts, which signs in with a test key. */
export const adopt = set;

export async function signOut() {
  // The cookie goes first: pages load again when the session changes.
  try {
    await api("/signout", {});
  } catch (e) {
    // Only our server can remove the cookie, so don't say it is gone.
    current = null;
    listeners.forEach((l) => l());
    throw e;
  }
  set(null);
}

/**
 * The secure session can end while the page is open. Dropping it brings the sign-in form
 * back in place, so nothing on the page is lost to a reload.
 */
export async function alive<T>(session: Session, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    const ended = !errorCode(e) && e instanceof Error && (e.name === "SessionExpiredError" || /session/i.test(e.message) && /expired|not found|invalid|unknown/i.test(e.message));
    if (ended && current === session) {
      current = null;
      listeners.forEach((l) => l());
    }
    throw e;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Credits for one side of a room, measured on testnet: open or join 130, allow the broker 190, seal 190. */
export const ROOM_COST = 520_000_000;
/** An estimate: an attempt has not been measured yet. */
export const ATTEMPT_COST = 400_000_000;

/** What reading the broker's permission costs, as the node reported on 23 Dec 2026. */
export const READ_COST = 10_000_000;
/** Terminal 3 wants a name before an account can receive credits. We don't ask for one, and /safety says so. */
const PLACEHOLDER = { first_name: "Peitho", last_name: "Guest" };

/** New accounts start with no credits. Our server covers the first ones. */
export async function ensureCredits(session: Session, need: number): Promise<void> {
  const { client } = session;
  const ready = async () => (await alive(session, client.getBalance())).available >= need;
  if (await ready()) return;
  let registered = false;
  let { state } = await api<{ state: string }>("/sponsor", {});
  // Credits are given once. If that was long ago, they are spent and waiting won't help.
  const patience = state === "done" ? 8_000 : 90_000;
  for (const deadline = Date.now() + patience; Date.now() < deadline; ) {
    if (state === "done" && (await ready())) return;
    if (state === "failed") break;
    // Only for an account with no profile at all, so nobody's real name is replaced.
    if (state === "no_profile") {
      if (registered) break;
      registered = true;
      await alive(session, client.submitUserInput({ profile: PLACEHOLDER }));
      ({ state } = await api<{ state: string }>("/sponsor", {}));
    }
    await wait(1500);
    ({ state } = await api<{ state: string }>("/sponsor"));
  }
  throw new Error(state === "done" ? "insufficient_credit" : "sponsorship_failed");
}

/** The dearest single step, measured on testnet: seal or grant 190, withdraw 170, revoke 30. */
export const STEP_COST = 190_000_000;

/** The first credits cover one seal. Taking a number back or another round can need more, so ask for it. */
export async function ensureStep(session: Session): Promise<void> {
  const ready = async () => (await alive(session, session.client.getBalance())).available >= STEP_COST;
  if (await ready()) return;
  await api("/sponsor/more", {});
  for (const deadline = Date.now() + 90_000; Date.now() < deadline; ) {
    await wait(1500);
    const { state } = await api<{ state: string }>("/sponsor/more");
    if (state === "failed") break;
    if (state === "done" && (await ready())) return;
  }
  throw new Error("insufficient_credit");
}
