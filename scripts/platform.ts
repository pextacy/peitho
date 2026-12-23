/** Gives a marketplace or agent platform a read-only key. Run it on the server, where the database is.
 *   npm run platform -- add "Name" [https://their-webhook]
 *   npm run platform -- list
 *   npm run platform -- rotate <id>    new key; the old one stops at once
 *   npm run platform -- test <id>      sends a signed "ping" to its webhook
 *   npm run platform -- remove <id> */
import { openDb } from "../server/src/db.ts";
import { pingWebhook, webhookUrl } from "../server/src/webhooks.ts";

const db = openDb(process.env.DB_PATH || "data/peitho.sqlite");
const [command, first = "", second] = process.argv.slice(2);
if (command === "add" && first.trim().length >= 2 && first.length <= 60) {
  const made = db.addPlatform(first.trim(), second ? webhookUrl(second) : null);
  console.log(`Platform ID (public)  ${made.id}\nAPI key               ${made.key}`);
  if (second) console.log(`Webhook secret        ${made.secret}`);
  console.log("The key cannot be shown again. Send it privately.");
} else if (command === "list") {
  for (const p of db.platforms()) console.log(`${p.id}  ${p.name}  ${p.webhook_url ?? "no webhook"}`);
} else if (command === "rotate" && first) {
  const key = db.rotatePlatformKey(first);
  console.log(key ? `New API key  ${key}\nThe old key no longer works. This one cannot be shown again.` : "There is no platform with that ID.");
} else if (command === "test" && first) {
  const hook = db.platformWebhook(first);
  const ok = hook?.webhook_url ? await pingWebhook(hook.webhook_url, hook.webhook_secret) : false;
  console.log(!hook ? "There is no platform with that ID." : !hook.webhook_url ? "This platform has no webhook." : ok ? "The webhook accepted the test event." : "The webhook did not answer with a 2xx within 10 seconds.");
  if (!ok) process.exitCode = 1;
} else if (command === "remove" && first) {
  console.log(db.removePlatform(first) ? "Removed. Its key no longer works." : "There is no platform with that ID.");
} else {
  console.error('Usage: npm run platform -- add "Name" [https://webhook] | list | rotate <id> | test <id> | remove <id>');
  process.exitCode = 1;
}
db.close();
