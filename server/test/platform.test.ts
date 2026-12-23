import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomStatus } from "@peitho/shared";
import { revealSeed, seedHash } from "../../scripts/challenge-floor.js";
import { createApp } from "../src/app.js";
import { openDb, type Db } from "../src/db.js";
import { creditsGiven } from "../src/jobs.js";
import { deliverWebhooks, pingWebhook, sign, webhookUrl } from "../src/webhooks.js";

const [ALICE, BOB] = ["a", "b"].map((c) => `did:t3n:${c.repeat(40)}`) as [string, string];
const ROOM = "ab".repeat(16);
let now: RoomStatus;
let db: Db;
let app: ReturnType<typeof createApp>;
let shop: ReturnType<Db["addPlatform"]>;
beforeEach(() => {
  now = {
    state: "joined", role: "seller", currency: "EUR", unit: "total", step: 1, mode: "signal", extras: [], round: 1,
    sealed: { you: true, them: false }, results: [], expires_at: Date.now() / 1000 + 3600,
  };
  db = openDb(":memory:");
  db.saveSession("ca", ALICE, Date.now() + 1e6);
  db.saveSession("cb", BOB, Date.now() + 1e6);
  shop = db.addPlatform("Craft Market", "https://shop.example/hook");
  const side = (did: string): RoomStatus => (did === ALICE ? now : { ...now, role: "buyer", sealed: { you: now.sealed.them, them: now.sealed.you } });
  app = createApp({ db, contract: "z:x:peitho", brokerDid: "", broker: { status: async (_r, did) => side(did), evaluate: async () => ({ round: 1, overlap: true, price: null }) } });
});
const send = async (path: string, headers: Record<string, string>, body?: object) => {
  const res = await app.request(`/api${path}`, {
    headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const as = (cookie: string) => ({ cookie: `t3n_t3_session=${cookie}` });
const key = (k: string) => ({ authorization: `Bearer ${k}` });
const open = (platform?: object) => send("/rooms", as("ca"), { room_id: ROOM, title: "Oak table", ...(platform ? { platform } : {}) });
const settle = async () => {
  now = { ...now, state: "settled", sealed: { you: false, them: false }, results: [{ round: 1, overlap: true, price: 90000 }] };
  await send(`/rooms/${ROOM}/nudge`, as("ca"), {});
};

describe("platforms", () => {
  it("read only rooms opened from their own link, and the guest is told", async () => {
    await open({ id: shop.id, ref: "order-7" });
    expect((await send(`/rooms/${ROOM}`, {})).body.platform).toBe("Craft Market");
    expect((await send(`/platform/rooms/${ROOM}`, key(shop.key))).body).toMatchObject({ ref: "order-7", state: "joined", results: [] });
    expect((await send("/platform/rooms?ref=order-7", key(shop.key))).body.rooms).toHaveLength(1);
    expect((await send("/platform/rooms?ref=order-8", key(shop.key))).body.rooms).toHaveLength(0);
    const other = db.addPlatform("Other", null);
    expect((await send(`/platform/rooms/${ROOM}`, key(other.key))).status).toBe(404);
    expect((await send("/platform/rooms", key(other.key))).body.rooms).toHaveLength(0);
    for (const bad of ["", "nope", shop.id, shop.secret]) expect((await send("/platform/rooms", key(bad))).status).toBe(401);
  });
  it("lose access when removed, and get none to a room opened without them", async () => {
    await open();
    expect((await send(`/rooms/${ROOM}`, {})).body.platform).toBeNull();
    expect((await send(`/platform/rooms/${ROOM}`, key(shop.key))).status).toBe(404);
    db.removePlatform(shop.id);
    expect((await send("/platform/rooms", key(shop.key))).status).toBe(401);
    expect((await send(`/platforms/${shop.id}`, {})).status).toBe(404);
  });
  it("cannot be invented, and a ref is a short plain label", async () => {
    expect((await open({ id: "00".repeat(8) })).status).toBe(404);
    expect((await open({ id: shop.id, ref: "a b" })).status).toBe(400);
    expect((await open({ id: shop.id, amount: 5 })).status).toBe(400);
  });
});

describe("webhooks", () => {
  it("send one signed event for each answer", async () => {
    await open({ id: shop.id, ref: "order-7" });
    const post = vi.fn(async (_url: string, _init: RequestInit) => new Response("ok"));
    await deliverWebhooks(db, post);
    expect(post).not.toHaveBeenCalled();
    await settle();
    await settle();
    await deliverWebhooks(db, post);
    await deliverWebhooks(db, post, Date.now() + 1e9);
    expect(post).toHaveBeenCalledOnce();
    const [url, init] = post.mock.calls[0]!;
    const headers = init.headers as Record<string, string>;
    expect(url).toBe("https://shop.example/hook");
    expect(init.redirect).toBe("error");
    expect(headers["peitho-signature"]).toBe(sign(shop.secret, Number(headers["peitho-timestamp"]), String(init.body)));
    expect(JSON.parse(String(init.body))).toEqual({
      event: "room.answered", room_id: ROOM, ref: "order-7", currency: "EUR", unit: "total", result: { round: 1, overlap: true, price: 90000 },
    });
  });
  it("retry a failure later, and give up in the end", async () => {
    await open({ id: shop.id });
    await settle();
    const post = vi.fn(async () => new Response("", { status: 500 }));
    const start = Date.now();
    await deliverWebhooks(db, post, start);
    await deliverWebhooks(db, post, start + 1000);
    expect(post).toHaveBeenCalledTimes(1);
    for (let day = 1; day < 12; day++) await deliverWebhooks(db, post, start + day * 86_400_000);
    expect(post).toHaveBeenCalledTimes(6);
  });
  it("only go to https addresses", () => {
    expect(webhookUrl("https://a.example/x")).toBe("https://a.example/x");
    for (const bad of ["http://a.example", "ftp://a.example", "https://u:p@a.example", "nope"]) expect(() => webhookUrl(bad)).toThrow();
  });
});

describe("funnel", () => {
  it("counts each step once, and leaves out test accounts", async () => {
    await open();
    await send(`/rooms/${ROOM}`, as("ca"));
    expect(db.funnel(new Set())).toEqual({ opened: 0, signed_in: 0, joined: 0, sealed: 0, answered: 0 });
    await send(`/rooms/${ROOM}`, {});
    await send(`/rooms/${ROOM}`, {});
    expect(db.funnel(new Set())).toEqual({ opened: 1, signed_in: 0, joined: 0, sealed: 0, answered: 0 });
    await send(`/rooms/${ROOM}/nudge`, as("cb"), {});
    expect(db.funnel(new Set())).toEqual({ opened: 1, signed_in: 1, joined: 1, sealed: 0, answered: 0 });
    now = { ...now, sealed: { you: false, them: true } };
    await send(`/rooms/${ROOM}/nudge`, as("cb"), {});
    expect(db.funnel(new Set())).toEqual({ opened: 1, signed_in: 1, joined: 1, sealed: 1, answered: 0 });
    await settle();
    expect(db.funnel(new Set())).toEqual({ opened: 1, signed_in: 1, joined: 1, sealed: 1, answered: 1 });
    expect(db.funnel(new Set([BOB])).opened).toBe(0);
  });
});

it("adds up starting credits across pages, once each, without test accounts", async () => {
  const row = (seq_no: number, over = {}) => ({ seq_no, kind: "transfer" as const, amount: 5, timestamp_ms: 0, direction: "out" as const, counterparty: BOB, note: "peitho starting credit", ...over });
  const pages = [
    { entries: [row(9), row(8, { note: "initial credit" }), row(7, { direction: "in" })], next_cursor: 7 },
    { entries: [row(7, { direction: "in" }), row(6, { counterparty: ALICE }), row(5)], next_cursor: null },
  ];
  const getUsage = vi.fn(async () => ({ balance: {} as never, ...pages.shift()! }));
  expect(await creditsGiven({ getUsage }, new Set([ALICE]))).toBe(10);
  expect(getUsage).toHaveBeenLastCalledWith({ limit: 200, kinds: ["transfer"], after_seq: 7 });
});

it("publishes a season's seed only if it matches the hash", () => {
  const seed = "ab".repeat(32);
  const table = `| 1 | 2026-12-23 | \`${seedHash(seed)}\` | not yet |\n| 2 | 2026-12-24 | \`${"c".repeat(64)}\` | not yet |`;
  const done = revealSeed(table, 1, seed);
  expect(done.split("\n")[0]).toBe(`| 1 | 2026-12-23 | \`${seedHash(seed)}\` | \`${seed}\` |`);
  expect(done.split("\n")[1]).toContain("not yet");
  expect(revealSeed(done, 1, seed)).toBe(done);
  expect(() => revealSeed(table, 2, seed)).toThrow("does not match");
});

it("opens a database made before the newer room columns", () => {
  const path = join(mkdtempSync(join(tmpdir(), "peitho-")), "old.sqlite");
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE rooms (id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_role TEXT NOT NULL, currency TEXT NOT NULL,
    unit TEXT NOT NULL, step INTEGER NOT NULL, mode TEXT NOT NULL, creator_did TEXT NOT NULL, guest_did TEXT, agent_code_hash TEXT, created_at INTEGER NOT NULL);
    INSERT INTO rooms VALUES ('${ROOM}', 'Old', 'seller', 'USD', 'total', 1, 'signal', '${ALICE}', NULL, NULL, ${Date.now()})`);
  old.close();
  for (let i = 0; i < 2; i++) {
    const again = openDb(path);
    expect(again.room(ROOM)).toMatchObject({ title: "Old", extras: [], platform_id: null });
    again.close();
  }
});

it("gives a platform a new key and ends the old one", async () => {
  await open({ id: shop.id });
  const next = db.rotatePlatformKey(shop.id)!;
  expect((await send("/platform/rooms", key(shop.key))).status).toBe(401);
  expect((await send("/platform/rooms", key(next))).body.rooms).toMatchObject([{ room_id: ROOM, state: "joined" }]);
  expect(db.rotatePlatformKey("0".repeat(16))).toBeNull();
});
it("sends a signed test event, and says so when it fails", async () => {
  const got = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
  expect(await pingWebhook("https://shop.example/hook", shop.secret, got, 5000)).toBe(true);
  const { headers, body } = got.mock.calls[0]![1] as { headers: Record<string, string>; body: string };
  expect(body).toBe('{"event":"ping"}');
  expect(headers["peitho-signature"]).toBe(sign(shop.secret, 5, body));
  expect(await pingWebhook("https://shop.example/hook", shop.secret, async () => new Response(null, { status: 500 }))).toBe(false);
  expect(await pingWebhook("https://shop.example/hook", shop.secret, async () => Promise.reject(new Error("down")))).toBe(false);
});
