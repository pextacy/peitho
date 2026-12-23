import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";
import { dailyBackup, tidy } from "../src/tidy.js";

const DAY = 86_400_000;
const ANN = "did:t3n:" + "a".repeat(40);
let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "peitho-tidy-"))));
afterEach(() => rmSync(folder, { recursive: true }));

it("keeps seven daily backups without chats, and never removes one made by hand", () => {
  const db = openDb(join(folder, "live.sqlite"));
  const to = join(folder, "backups");
  db.addExchange("t", "chat canary", "a");
  mkdirSync(to);
  writeFileSync(join(to, "peitho-2020.sqlite"), "mine");
  writeFileSync(join(to, "daily.partial"), "left by a crash");
  const start = Date.UTC(2026, 11, 1);
  for (let i = 0; i < 9; i++) dailyBackup(db, to, start + i * DAY);
  dailyBackup(db, to, start + 8 * DAY);
  const files = readdirSync(to).sort();
  expect(files).toHaveLength(8);
  expect(files[0]).toBe("daily-2026-12-03.sqlite");
  expect(files).toContain("peitho-2020.sqlite");
  expect(readFileSync(join(to, files[0]!)).includes("canary")).toBe(false);
  db.close();
});
it("leaves no trace of a deleted chat in the database files", () => {
  const db = openDb(join(folder, "live.sqlite"));
  db.addExchange("t", "chat canary", "a");
  db.clearThread("t");
  tidy(db, null);
  for (const f of readdirSync(folder)) expect(readFileSync(join(folder, f)).includes("canary"), f).toBe(false);
  db.close();
});
it("refuses extra credits at once when none are given, and lets the person ask again later", () => {
  const db = openDb(":memory:");
  db.requestSponsorship(ANN, "ip", { perIp: 9, perDay: 9 });
  db.setSponsorship(ANN, "done");
  db.addRoom("1".repeat(32), { title: "Site", creator_role: "seller", currency: "USD", unit: "total", step: 1, mode: "signal", extras: [] }, ANN);
  for (let i = 0; i < 4; i++) {
    expect(db.requestTopup(ANN, 9)).toBe("ok");
    db.refuseTopups();
    expect(db.topupState(ANN)).toBe("failed");
  }
  expect(db.requestTopup(ANN, 9)).toBe("ok");
  expect(db.pendingTopups()).toHaveLength(1);
});
it("lets a browser keep built files but not the page that names them", async () => {
  mkdirSync(join(folder, "assets"));
  writeFileSync(join(folder, "index.html"), "<p>page</p>");
  writeFileSync(join(folder, "assets", "a.js"), "1");
  const { relative } = await import("node:path");
  const app = createApp({ db: openDb(":memory:"), brokerDid: "", contract: "", webRoot: relative(process.cwd(), folder) });
  const get = (path: string) => app.request(path);
  expect((await get("/assets/a.js")).headers.get("cache-control")).toContain("immutable");
  for (const page of ["/", "/new"]) expect((await get(page)).headers.get("cache-control")).toBe("no-cache");
  const gone = await get("/assets/old.js");
  expect(gone.status).toBe(404);
  expect(gone.headers.get("cache-control")).toBe("no-cache");
  expect((await get("/api/health")).headers.get("cache-control")).toBe("no-store");
});
