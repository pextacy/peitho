/** Copies the database while the app runs, without chats, sessions or deal titles.
 *   npm run backup [-- <folder>]        default: data/backups */
import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openDb } from "../server/src/db.ts";

const folder = process.argv[2] ?? "data/backups";
mkdirSync(folder, { recursive: true, mode: 0o700 });
const file = join(folder, `peitho-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
const db = openDb(process.env.DB_PATH || "data/peitho.sqlite");
db.backup(file);
db.close();
chmodSync(file, 0o600);
console.log(`Saved ${file}. It lists users' DIDs, so keep it private.`);
