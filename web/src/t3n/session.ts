import { useSyncExternalStore } from "react";
import type { GuestToHostHandlers, T3nClient } from "@terminal3/t3n-sdk";
import { api } from "../api";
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
function set(session: Session | null) {
  current = session;
  listeners.forEach((l) => l());
}
/** Kept in memory only. Reloading the page ends it. */
export const useSession = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => current,
  );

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
  await api("/signout", {}).catch(() => undefined);
  set(null);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Credits for one side of a room, measured on testnet: open or join 130, allow the broker 190, seal 190. */
export const ROOM_COST = 520_000_000;
/** An estimate: an attempt has not been measured yet. */
export const ATTEMPT_COST = 400_000_000;

/** New accounts start with no credits. Our server covers the first ones. */
export async function ensureCredits({ client }: Session, need: number): Promise<void> {
  const ready = async () => (await client.getBalance()).available >= need;
  if (await ready()) return;
  let registered = false;
  let { state } = await api<{ state: string }>("/sponsor", {});
  // Credits are given once. If that was long ago, they are spent and waiting won't help.
  const patience = state === "done" ? 8_000 : 90_000;
  for (const deadline = Date.now() + patience; Date.now() < deadline; ) {
    if (state === "done" && (await ready())) return;
    if (state === "failed") {
      if (registered) break;
      // Joining our organisation can need a user record, which this creates.
      registered = true;
      await client.submitUserInput({ profile: {} });
      ({ state } = await api<{ state: string }>("/sponsor", {}));
    }
    await wait(1500);
    ({ state } = await api<{ state: string }>("/sponsor"));
  }
  throw new Error(state === "done" ? "insufficient_credit" : "sponsorship_failed");
}
