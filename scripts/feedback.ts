/** Shows why people stopped at an invite, and how far rooms got. Our own counts, last 30 days. */
import { readFileSync } from "node:fs";
import { openDb } from "../server/src/db.ts";
import { parseExcluded } from "../server/src/traction.ts";

const db = openDb(process.env.DB_PATH || "data/peitho.sqlite");
console.log("Steps reached, without team and test accounts");
console.table(db.funnel(parseExcluded(readFileSync(new URL("../docs/excluded-dids.md", import.meta.url), "utf8"))));
console.log("Reasons given for stopping");
console.table(db.feedback());
db.close();
