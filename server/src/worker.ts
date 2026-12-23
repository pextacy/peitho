/**
 * Holds the organisation key, so it has no network listener. It takes two fixed
 * jobs from the database: give a user credits, and refresh the counts.
 */
import { readFile } from "node:fs/promises";
import type { T3nClient } from "@terminal3/t3n-sdk";
import { connectWithKey, required } from "../../scripts/lib.ts";
import { openDb } from "./db.js";
import { creditsGiven, readLog, sponsor, topUp } from "./jobs.js";
import { countTraction, parseExcluded } from "./traction.js";

const JOB_MS = 2_000;
const TRACTION_MS = 120_000;
const PURGE_MS = 3_600_000;

const db = openDb(process.env.DB_PATH || "data/peitho.sqlite");
const orgDid = required("ORG_DID");
const contract = required("PUBLIC_CONTRACT");
function units(name: string): number {
  const value = Number(process.env[name] || 0);
  if (!Number.isSafeInteger(value) || value < 0 || value > 2_000_000_000) throw new Error(`${name} must be 0 to 2000000000`);
  return value;
}
const amount = units("SPONSOR_AMOUNT_BASE_UNITS");
const extra = units("SPONSOR_TOPUP_BASE_UNITS");

if (extra === 0) console.log("Extra credits are off because SPONSOR_TOPUP_BASE_UNITS is 0");
let session = await connectWithKey(required("T3N_API_KEY"));
console.log(`Worker connected${amount > 0 ? "" : "; sponsorship is off because SPONSOR_AMOUNT_BASE_UNITS is 0"}`);

async function refreshTraction(client: T3nClient) {
  const excluded = parseExcluded(await readFile(new URL("../../docs/excluded-dids.md", import.meta.url), "utf8"));
  excluded.add(session.did);
  db.saveTraction(countTraction(await readLog(client, contract), contract, excluded, {
    credits_given: await creditsGiven(client, excluded), ...db.echo(excluded), funnel: db.funnel(excluded),
  }));
}

let nextTraction = 0;
let nextPurge = 0;
for (;;) {
  try {
    if (amount > 0 && !db.isOff("sponsor")) for (const did of db.pendingSponsorships()) await sponsor(db, session.client, orgDid, did, amount);
    if (extra > 0 && !db.isOff("sponsor")) for (const job of db.pendingTopups()) await topUp(db, session.client, job, extra);
    if (extra === 0) db.refuseTopups();
    if (Date.now() >= nextPurge) {
      db.purge();
      nextPurge = Date.now() + PURGE_MS;
    }
    if (Date.now() >= nextTraction) {
      nextTraction = Date.now() + TRACTION_MS;
      await refreshTraction(session.client);
    }
    db.workerSeen(); // Only after a pass with no failure, so /api/health shows a stuck worker.
  } catch {
    console.error("Worker step failed; opening a new session");
    await new Promise((r) => setTimeout(r, 10_000));
    session = await connectWithKey(required("T3N_API_KEY")).catch(() => session);
  }
  await new Promise((r) => setTimeout(r, JOB_MS));
}
