/** Stops or restarts part of the live app at once, without a restart. Run it on the server, where the database is.
 *   npm run switch                      shows all switches
 *   npm run switch -- sponsor off       sponsor | chat | challenge, on | off */
import { SWITCHES, openDb } from "../server/src/db.ts";

const db = openDb(process.env.DB_PATH || "data/peitho.sqlite");
const [name, state] = process.argv.slice(2);
const found = SWITCHES.find((s) => s === name);
if (found && (state === "on" || state === "off")) db.setOff(found, state === "off");
else if (name !== undefined) {
  console.error(`Usage: npm run switch -- ${SWITCHES.join("|")} on|off`);
  process.exitCode = 1;
}
for (const s of SWITCHES) console.log(`${s.padEnd(10)} ${db.isOff(s) ? "OFF" : "on, if it is set up in .env"}`);
db.close();
