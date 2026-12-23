import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { today, type Db } from "./db.js";

const DAILY = /^daily-\d{4}-\d{2}-\d{2}\.sqlite$/;
const KEEP = 7;

/** One copy a day, the last seven kept. Copies made by hand have other names and are never touched. */
export function dailyBackup(db: Db, folder: string, now = Date.now()): void {
  const file = join(folder, `daily-${today(now)}.sqlite`);
  if (existsSync(file)) return;
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // The copy holds chats until they are taken out, so it gets its real name only after that.
  const unfinished = join(folder, "daily.partial");
  rmSync(unfinished, { force: true });
  try {
    db.backup(unfinished);
    chmodSync(unfinished, 0o600);
    renameSync(unfinished, file);
  } finally {
    rmSync(unfinished, { force: true });
  }
  for (const old of readdirSync(folder).filter((f) => DAILY.test(f)).sort().slice(0, -KEEP)) rmSync(join(folder, old));
}

/** Run by the public server, so old chats and titles go on time even when the worker is down. */
export function tidy(db: Db, backups: string | null): void {
  try {
    db.purge();
  } catch {
    console.error("Deleting old records failed; trying again in an hour");
  }
  try {
    if (backups) dailyBackup(db, backups);
  } catch {
    console.error("The daily backup failed; trying again in an hour");
  }
}
