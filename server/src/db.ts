import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Funnel, RoomStatus, RoomTerms, RoundResult, Traction } from "@peitho/shared";

export const hash = (text: string) => createHash("sha256").update(text).digest("hex");
export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const DAY = 86_400_000;

export interface RoomRow extends RoomTerms {
  id: string;
  creator_did: string;
  guest_did: string | null;
  agent_code_hash: string | null;
  platform_id: string | null;
  platform_ref: string | null;
  created_at: number;
}
export interface AttemptRow {
  id: string;
  did: string;
  echo_floor: number;
  echo_leaked: number;
  echo_used: number;
  peitho_used: number;
  finished: number;
}
export interface Platform {
  id: string;
  name: string;
  webhook_url: string | null;
}
export interface Delivery extends Omit<RoundResult, "overlap"> {
  room_id: string;
  overlap: number;
  tries: number;
  ref: string | null;
  currency: string;
  unit: string;
  webhook_url: string;
  webhook_secret: string;
}
export type SponsorState = "pending" | "funding" | "done" | "failed";
export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export function openDb(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (cookie_hash TEXT PRIMARY KEY, did TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_role TEXT NOT NULL, currency TEXT NOT NULL,
      unit TEXT NOT NULL, step INTEGER NOT NULL, mode TEXT NOT NULL, creator_did TEXT NOT NULL,
      guest_did TEXT, agent_code_hash TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sponsorships (
      did TEXT PRIMARY KEY, ip_hash TEXT NOT NULL, day TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS attempts (
      id TEXT PRIMARY KEY, did TEXT NOT NULL, day TEXT NOT NULL, echo_floor INTEGER NOT NULL,
      echo_leaked INTEGER NOT NULL DEFAULT 0, echo_used INTEGER NOT NULL DEFAULT 0,
      peitho_used INTEGER NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0, UNIQUE (did, day));
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, thread TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS messages_thread ON messages (thread, id);
    CREATE TABLE IF NOT EXISTS platforms (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, webhook_url TEXT, webhook_secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS deliveries (
      room_id TEXT NOT NULL, round INTEGER NOT NULL, overlap INTEGER NOT NULL, price INTEGER,
      tries INTEGER NOT NULL DEFAULT 0, due_at INTEGER, PRIMARY KEY (room_id, round));
    CREATE TABLE IF NOT EXISTS llm_spend (day TEXT PRIMARY KEY, micro_usd INTEGER NOT NULL);
  `);
  // Added after the first databases were made.
  const columns = new Set(db.prepare("PRAGMA table_info(rooms)").all().map((c) => c.name));
  for (const [name, type] of [
    ["extras", "TEXT NOT NULL DEFAULT '[]'"], ["platform_id", "TEXT"], ["platform_ref", "TEXT"],
    ["link_opened", "INTEGER NOT NULL DEFAULT 0"], ["guest_sealed", "INTEGER NOT NULL DEFAULT 0"], ["answered", "INTEGER NOT NULL DEFAULT 0"],
  ] as const) {
    if (!columns.has(name)) db.exec(`ALTER TABLE rooms ADD COLUMN ${name} ${type}`);
  }
  const one = <T>(sql: string, ...args: (string | number | null)[]) => db.prepare(sql).get(...args) as T | undefined;
  const run = (sql: string, ...args: (string | number | null)[]) => Number(db.prepare(sql).run(...args).changes);

  const setting = (key: string) => one<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value;
  run("INSERT OR IGNORE INTO settings VALUES ('ip_salt', ?)", randomBytes(32).toString("hex"));

  return {
    close: () => db.close(),

    // Only a hash of T3N's session cookie is kept.
    saveSession: (cookie: string, did: string, expiresAt: number) =>
      run("INSERT OR REPLACE INTO sessions VALUES (?, ?, ?)", hash(cookie), did, expiresAt),
    sessionDid: (cookie: string) =>
      one<{ did: string }>("SELECT did FROM sessions WHERE cookie_hash = ? AND expires_at > ?", hash(cookie), Date.now())?.did,
    dropSession: (cookie: string) => run("DELETE FROM sessions WHERE cookie_hash = ?", hash(cookie)),

    addRoom: (id: string, t: RoomTerms, did: string, platform?: { id: string; ref?: string | undefined }) =>
      run(
        `INSERT OR IGNORE INTO rooms (id, title, creator_role, currency, unit, step, mode, extras, creator_did, created_at, platform_id, platform_ref)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, t.title, t.creator_role, t.currency, t.unit, t.step, t.mode, JSON.stringify(t.extras), did, Date.now(), platform?.id ?? null, platform?.ref ?? null,
      ) === 1,
    room(id: string): RoomRow | undefined {
      const row = one<Omit<RoomRow, "extras"> & { extras: string }>("SELECT * FROM rooms WHERE id = ?", id);
      return row && { ...row, extras: JSON.parse(row.extras) as RoomRow["extras"] };
    },
    setGuest: (id: string, did: string) => run("UPDATE rooms SET guest_did = ? WHERE id = ? AND guest_did IS NULL", did, id),
    setAgentCode: (id: string, code: string) => run("UPDATE rooms SET agent_code_hash = ? WHERE id = ?", hash(code), id),

    // ---- Progress of each room, for the funnel and for platforms ----

    linkOpened: (id: string) => run("UPDATE rooms SET link_opened = 1 WHERE id = ? AND link_opened = 0", id),
    /** Records what a status shows. `s` may be from either side's view. */
    noteStatus(id: string, s: RoomStatus) {
      const room = one<{ creator_role: string; webhook_url: string | null }>(
        "SELECT r.creator_role, p.webhook_url FROM rooms r LEFT JOIN platforms p ON p.id = r.platform_id WHERE r.id = ?", id);
      if (!room) return;
      const answered = s.results.length > 0;
      if (answered || (s.role === room.creator_role ? s.sealed.them : s.sealed.you)) run("UPDATE rooms SET guest_sealed = 1 WHERE id = ?", id);
      if (answered) run("UPDATE rooms SET answered = 1 WHERE id = ?", id);
      if (!room.webhook_url) return;
      for (const r of s.results) {
        run("INSERT OR IGNORE INTO deliveries (room_id, round, overlap, price, due_at) VALUES (?, ?, ?, ?, ?)", id, r.round, r.overlap ? 1 : 0, r.price, Date.now());
      }
    },
    /** Leaves out rooms a team or test account took part in. */
    funnel(excluded: Set<string>): Funnel {
      const rows = db.prepare("SELECT creator_did, guest_did, link_opened, guest_sealed, answered FROM rooms").all() as unknown as {
        creator_did: string; guest_did: string | null; link_opened: number; guest_sealed: number; answered: number;
      }[];
      const real = rows.filter((r) => !excluded.has(r.creator_did) && !(r.guest_did && excluded.has(r.guest_did)));
      const count = (test: (r: (typeof rows)[number]) => unknown) => real.filter(test).length;
      return {
        opened: count((r) => r.link_opened || r.guest_did),
        joined: count((r) => r.guest_did),
        sealed: count((r) => r.guest_did && r.guest_sealed),
        answered: count((r) => r.guest_did && r.answered),
      };
    },

    // ---- Platforms ----

    addPlatform(name: string, webhookUrl: string | null) {
      const made = { id: randomBytes(8).toString("hex"), key: `pk_${randomBytes(24).toString("base64url")}`, secret: randomBytes(32).toString("hex") };
      run("INSERT INTO platforms VALUES (?, ?, ?, ?, ?)", made.id, name, hash(made.key), webhookUrl, made.secret);
      return made;
    },
    platforms: () => db.prepare("SELECT id, name, webhook_url FROM platforms ORDER BY name").all() as unknown as Platform[],
    platform: (id: string) => one<Platform>("SELECT id, name, webhook_url FROM platforms WHERE id = ?", id),
    platformByKey: (key: string) => one<Platform>("SELECT id, name, webhook_url FROM platforms WHERE key_hash = ?", hash(key)),
    removePlatform: (id: string) => run("DELETE FROM platforms WHERE id = ?", id) === 1,
    platformRooms: (id: string, ref: string | null) =>
      (db.prepare("SELECT id, platform_ref AS ref, created_at FROM rooms WHERE platform_id = ? AND (? IS NULL OR platform_ref = ?) ORDER BY created_at DESC LIMIT 100")
        .all(id, ref, ref) as unknown as { id: string; ref: string | null; created_at: number }[]),
    dueDeliveries: (now: number) =>
      db.prepare(`SELECT d.room_id, d.round, d.overlap, d.price, d.tries, r.platform_ref AS ref, r.currency, r.unit, p.webhook_url, p.webhook_secret
        FROM deliveries d JOIN rooms r ON r.id = d.room_id JOIN platforms p ON p.id = r.platform_id
        WHERE d.due_at <= ? AND p.webhook_url IS NOT NULL ORDER BY d.due_at LIMIT 20`).all(now) as unknown as Delivery[],
    deliveryTried: (d: Delivery, nextAt: number | null) =>
      run("UPDATE deliveries SET tries = tries + 1, due_at = ? WHERE room_id = ? AND round = ?", nextAt, d.room_id, d.round),
    deliveryDone: (d: Delivery) => run("UPDATE deliveries SET due_at = NULL WHERE room_id = ? AND round = ?", d.room_id, d.round),

    sponsorship: (did: string) =>
      one<{ state: SponsorState; tries: number }>("SELECT state, tries FROM sponsorships WHERE did = ?", did),
    requestSponsorship(did: string, ip: string, caps: { perIp: number; perDay: number }): "ok" | "capped" {
      const day = today();
      const ipHash = hash(`${setting("ip_salt")}:${day}:${ip}`);
      const count = (sql: string, ...a: string[]) => one<{ n: number }>(sql, ...a)?.n ?? 0;
      if (count("SELECT count(*) n FROM sponsorships WHERE day = ?", day) >= caps.perDay) return "capped";
      if (count("SELECT count(*) n FROM sponsorships WHERE day = ? AND ip_hash = ?", day, ipHash) >= caps.perIp) return "capped";
      run("INSERT OR IGNORE INTO sponsorships (did, ip_hash, day, state) VALUES (?, ?, ?, 'pending')", did, ipHash, day);
      return "ok";
    },
    retrySponsorship: (did: string) =>
      run("UPDATE sponsorships SET state = 'pending', tries = tries + 1 WHERE did = ? AND state = 'failed' AND tries < 3", did) === 1,
    pendingSponsorships: () =>
      (db.prepare("SELECT did FROM sponsorships WHERE state = 'pending' LIMIT 10").all() as { did: string }[]).map((r) => r.did),
    setSponsorship: (did: string, state: SponsorState) => run("UPDATE sponsorships SET state = ? WHERE did = ?", state, did),

    addAttempt: (id: string, did: string, echoFloor: number) =>
      run("INSERT OR IGNORE INTO attempts (id, did, day, echo_floor) VALUES (?, ?, ?, ?)", id, did, today(), echoFloor) === 1,
    attempt: (id: string) => one<AttemptRow>("SELECT * FROM attempts WHERE id = ?", id),
    /** Counts the message before the model runs, so parallel requests cannot pass the cap. */
    takeMessage: (id: string, agent: "echo" | "peitho", cap: number) =>
      run(`UPDATE attempts SET ${agent}_used = ${agent}_used + 1 WHERE id = ? AND finished = 0 AND ${agent}_used < ?`, id, cap) === 1,
    giveBackMessage: (id: string, agent: "echo" | "peitho") =>
      run(`UPDATE attempts SET ${agent}_used = ${agent}_used - 1 WHERE id = ? AND ${agent}_used > 0`, id),
    markLeaked: (id: string) => run("UPDATE attempts SET echo_leaked = 1 WHERE id = ?", id),
    finishAttempt: (id: string) => run("UPDATE attempts SET finished = 1 WHERE id = ?", id),

    thread: (thread: string, limit = 20) =>
      (db.prepare("SELECT role, text FROM messages WHERE thread = ? ORDER BY id DESC LIMIT ?").all(thread, limit) as unknown as ChatMessage[]).reverse(),
    addExchange(thread: string, user: string, assistant: string) {
      const now = Date.now();
      run("INSERT INTO messages (thread, role, text, created_at) VALUES (?, 'user', ?, ?), (?, 'assistant', ?, ?)", thread, user, now, thread, assistant, now);
    },

    /** Reserves the worst case first; `settleSpend` returns what was not used. */
    reserveSpend(microUsd: number, capMicroUsd: number, day = today()): boolean {
      run("INSERT OR IGNORE INTO llm_spend VALUES (?, 0)", day);
      return run("UPDATE llm_spend SET micro_usd = micro_usd + ? WHERE day = ? AND micro_usd + ? <= ?", microUsd, day, microUsd, capMicroUsd) === 1;
    },
    settleSpend: (reserved: number, actual: number, day = today()) =>
      run("UPDATE llm_spend SET micro_usd = micro_usd + ? WHERE day = ?", actual - reserved, day),

    saveTraction: (t: Traction) => run("INSERT OR REPLACE INTO settings VALUES ('traction', ?)", JSON.stringify(t)),
    traction: (): Traction | null => JSON.parse(setting("traction") ?? "null") as Traction | null,

    /** Titles go after 30 days, chats after 7. */
    purge(now = Date.now()) {
      run("DELETE FROM messages WHERE created_at < ?", now - 7 * DAY);
      run("DELETE FROM rooms WHERE created_at < ?", now - 30 * DAY);
      run("DELETE FROM deliveries WHERE room_id NOT IN (SELECT id FROM rooms)");
      run("DELETE FROM sessions WHERE expires_at < ?", now);
    },
  };
}
export type Db = ReturnType<typeof openDb>;
