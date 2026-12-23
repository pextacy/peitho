/** Saves the activity log and T3N's signed usage report to proof/ (git-ignored: it lists users' DIDs). */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createUsageReportClientFromSession, getNodeUrl } from "@terminal3/t3n-sdk";
import { openDb } from "../server/src/db.ts";
import { creditsGiven, readLog } from "../server/src/jobs.ts";
import { countTraction, parseExcluded } from "../server/src/traction.ts";
import { connectWithKey, required } from "./lib.ts";

const contract = required("PUBLIC_CONTRACT");
const { client, did } = await connectWithKey(required("T3N_API_KEY"));
const entries = await readLog(client, contract);

const excluded = parseExcluded(await readFile(new URL("../docs/excluded-dids.md", import.meta.url), "utf8"));
excluded.add(did);
const db = openDb(process.env.DB_PATH || "data/peitho.sqlite");
const counts = countTraction(entries, contract, excluded, {
  credits_given: await creditsGiven(client, excluded),
  ...db.echo(excluded),
  funnel: db.funnel(excluded),
});
const report = await createUsageReportClientFromSession(client, getNodeUrl()).getOrgUsageReport({
  orgDid: required("ORG_DID"), fromMs: Date.UTC(2026, 11, 22), toMs: Date.now(),
});
const dir = new URL("../proof/", import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL("activity.json", dir), JSON.stringify(entries, null, 2));
await writeFile(new URL("usage-report.json", dir), JSON.stringify(report, null, 2));
// The signed bytes themselves, readable. T3N doesn't document the fields, so nothing here interprets them.
await writeFile(new URL("usage-report-body.json", dir), Buffer.from(report.report_b64, "base64"));
await writeFile(new URL("counts.json", dir), JSON.stringify(counts, null, 2));
console.log(counts, report.truncated ? "WARNING: the usage report is truncated" : "");
console.log("Compare these counts with /traction before you submit.");
process.exit(0);
