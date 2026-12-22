import { createHmac } from "node:crypto";
import type { Db } from "./db.js";
import type { FetchImpl } from "./proxy.js";

/** Seconds to wait after each failed try. After the last one we give up. */
const WAITS = [30, 120, 600, 3600, 6 * 3600];

export const sign = (secret: string, timestamp: number, body: string) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

/** HTTPS only, except for a test server on this machine. */
export function webhookUrl(text: string): string {
  const url = new URL(text);
  const local = url.protocol === "http:" && url.hostname === "127.0.0.1";
  if ((url.protocol !== "https:" && !local) || url.username || url.password) throw new Error("The webhook must be an https:// address with no password in it");
  return url.href;
}

/** Sends what is due. The body holds the answer both sides already see; the contract never gives us a limit. */
export async function deliverWebhooks(db: Db, fetchImpl: FetchImpl = fetch, now = Date.now()): Promise<void> {
  await Promise.all(
    db.dueDeliveries(now).map(async (d) => {
      const body = JSON.stringify({
        event: "room.answered",
        room_id: d.room_id,
        ref: d.ref,
        currency: d.currency,
        unit: d.unit,
        result: { round: d.round, overlap: d.overlap === 1, price: d.price },
      });
      const timestamp = Math.floor(now / 1000);
      // Claimed first, so a slow receiver is not sent the same event by the next pass.
      const wait = WAITS[d.tries];
      db.deliveryTried(d, wait === undefined ? null : now + wait * 1000);
      try {
        const res = await fetchImpl(d.webhook_url, {
          method: "POST",
          redirect: "error",
          headers: { "content-type": "application/json", "peitho-timestamp": String(timestamp), "peitho-signature": sign(d.webhook_secret, timestamp, body) },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        await res.body?.cancel();
        if (res.ok) db.deliveryDone(d);
      } catch {
        // Tried again later.
      }
    }),
  );
}
