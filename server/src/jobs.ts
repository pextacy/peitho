import type { ActivityEntry, T3nClient, UsageEntry } from "@terminal3/t3n-sdk";
import type { Db } from "./db.js";

const CREDIT_NOTE = "peitho starting credit";
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Adds one user to our organisation and gives them starting credits, at most once. */
export async function sponsor(
  db: Db,
  client: Pick<T3nClient, "addOrganisationMember" | "fundAgent">,
  orgDid: string,
  did: string,
  amount: number,
): Promise<void> {
  try {
    await client.addOrganisationMember(orgDid, did);
  } catch (e) {
    if (!/already/i.test(text(e))) {
      // The page can create a missing profile and ask again. It must not touch one that exists.
      db.setSponsorship(did, /does not exist/i.test(text(e)) ? "no_profile" : "failed");
      return;
    }
  }
  // Saved before the transfer: after a crash here the job stays put instead of paying twice.
  db.setSponsorship(did, "funding");
  try {
    await client.fundAgent(did, amount, { note: CREDIT_NOTE });
    db.setSponsorship(did, "done");
  } catch {
    console.error("A credit transfer did not confirm. Check it by hand; it is not retried.");
  }
}

/** Sends extra credits once. Like the first ones, a transfer that may have gone through is never repeated. */
export async function topUp(db: Db, client: Pick<T3nClient, "fundAgent">, job: { id: number; did: string }, amount: number): Promise<void> {
  db.setTopup(job.id, "funding");
  try {
    await client.fundAgent(job.did, amount, { note: CREDIT_NOTE });
    db.setTopup(job.id, "done");
  } catch {
    console.error("An extra credit transfer did not confirm. Check it by hand; it is not retried.");
  }
}

/** Reads every page. Short pages are normal; only a null `next_seq` ends the log. */
export async function readLog(client: Pick<T3nClient, "getActivityLog">, contract: string): Promise<ActivityEntry[]> {
  const all: ActivityEntry[] = [];
  let before: number | null | undefined;
  do {
    const page = await client.getActivityLog({ limit: 1000, contract, ...(before != null ? { before_seq: before } : {}) });
    all.push(...page.entries);
    before = page.next_seq;
  } while (before != null);
  return all;
}

/** Starting credits that reached accounts outside the exclusion list, from T3N's own transfer record. */
export async function creditsGiven(client: Pick<T3nClient, "getUsage">, excluded: Set<string>): Promise<number> {
  const seen = new Map<number, UsageEntry>();
  let after: number | null | undefined;
  do {
    const page = await client.getUsage({ limit: 200, kinds: ["transfer"], ...(after != null ? { after_seq: after } : {}) });
    for (const e of page.entries) seen.set(e.seq_no, e);
    // The cursor counts down. Stop if it does not, or a bad reply would loop for ever.
    if (page.next_cursor != null && after != null && page.next_cursor >= after) break;
    after = page.next_cursor;
  } while (after != null);
  return [...seen.values()]
    .filter((e) => e.direction === "out" && e.note === CREDIT_NOTE && !(e.counterparty && excluded.has(e.counterparty)))
    .reduce((sum, e) => sum + e.amount, 0);
}
