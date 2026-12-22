/** Gives a marketplace or agent platform a read-only key. Run it on the server, where the database is.
 *   npm run platform -- add "Name" [https://their-webhook]
 *   npm run platform -- list
 *   npm run platform -- remove <id> */
import { openDb } from "../server/src/db.ts";
import { webhookUrl } from "../server/src/webhooks.ts";

const db = openDb(process.env.DB_PATH || "data/peitho.sqlite");
const [command, first = "", second] = process.argv.slice(2);
if (command === "add" && first.trim().length >= 2 && first.length <= 60) {
  const made = db.addPlatform(first.trim(), second ? webhookUrl(second) : null);
  console.log(`Platform ID (public)  ${made.id}\nAPI key               ${made.key}`);
  if (second) console.log(`Webhook secret        ${made.secret}`);
  console.log("The key cannot be shown again. Send it privately.");
} else if (command === "list") {
  for (const p of db.platforms()) console.log(`${p.id}  ${p.name}  ${p.webhook_url ?? "no webhook"}`);
} else if (command === "remove" && first) {
  console.log(db.removePlatform(first) ? "Removed. Its key no longer works." : "There is no platform with that ID.");
} else {
  console.error('Usage: npm run platform -- add "Name" [https://webhook] | list | remove <id>');
  process.exitCode = 1;
}
db.close();
