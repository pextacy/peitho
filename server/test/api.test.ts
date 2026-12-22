import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomStatus } from "@peitho/shared";
import { createApp, ipGroup } from "../src/app.js";
import type { Broker } from "../src/broker.js";
import { openDb, type Db } from "../src/db.js";
import { LlmUnavailable, type Ask } from "../src/llm.js";

const did = (c: string) => `did:t3n:${c.repeat(40)}`;
const [ALICE, BOB, EVE] = [did("a"), did("b"), did("e")];
const ROOM = "ab".repeat(16);
const status = (over: Partial<RoomStatus> = {}): RoomStatus => ({
  state: "joined", role: "seller", currency: "USD", unit: "total", step: 1, mode: "signal", extras: [], round: 1,
  sealed: { you: true, them: false }, results: [], expires_at: Date.now() / 1000 + 3600, ...over,
});

let db: Db;
let broker: { [K in keyof Broker]: ReturnType<typeof vi.fn<Broker[K]>> };
let ask: ReturnType<typeof vi.fn<Ask>>;
let app: ReturnType<typeof createApp>;
beforeEach(() => {
  db = openDb(":memory:");
  for (const [cookie, who] of [["ca", ALICE], ["cb", BOB], ["ce", EVE]] as const) db.saveSession(cookie, who, Date.now() + 1e6);
  broker = {
    status: vi.fn(async (_room, who) => {
      if (who === EVE) throw new Error("T3N_ERROR[not_party]");
      return who === ALICE ? status() : status({ role: "buyer", sealed: { you: false, them: true } });
    }),
    evaluate: vi.fn(async () => ({ round: 1, overlap: true, price: null })),
  };
  ask = vi.fn(async () => "hello");
  app = createApp({ db, contract: "z:x:peitho", brokerDid: did("f"), broker, ask, models: ["a/one", "b/two"], sponsor: { enabled: true, perIp: 2, perDay: 3 } });
});

const call = async (path: string, who: string | null, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await app.request(`/api${path}`, {
    headers: { ...(who ? { cookie: `t3n_t3_session=${who}` } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const open = () => call("/rooms", "ca", { room_id: ROOM, title: "Bakery website" });

describe("sign-in", () => {
  it("takes the DID only from a cookie the node set", async () => {
    const claims = Buffer.from(JSON.stringify({ did: BOB, exp: Date.now() / 1000 + 600 })).toString("base64url");
    const fetchImpl = async () => new Response("{}", { headers: { "set-cookie": `t3_session=x.${claims}.sig; HttpOnly; Path=/` } });
    app = createApp({ db, contract: "", brokerDid: "", fetchImpl });
    const forged = { cookie: `t3n_t3_session=x.${claims}.sig` };
    expect((await app.request("/api/me", { headers: forged })).status).toBe(401);
    const res = await app.request("/t3n/api/rpc", { method: "POST", body: "x" });
    expect(res.headers.get("set-cookie")).toContain("Path=/;");
    expect(await (await app.request("/api/me", { headers: forged })).json()).toEqual({ did: BOB });
  });
  it("ends on sign-out and on expiry", async () => {
    db.saveSession("old", ALICE, Date.now() - 1);
    expect((await call("/me", "old")).status).toBe(401);
    await call("/signout", "ca", {});
    expect((await call("/me", "ca")).status).toBe(401);
  });
  it.each(["/me", "/sponsor", `/rooms/${ROOM}/state`])("%s needs it", async (path) => expect((await call(path, null)).status).toBe(401));
});

describe("rooms", () => {
  it("takes the terms from the contract and refuses extra fields", async () => {
    for (const extra of [{ amount: 5 }, { limit: 5 }, { currency: "EUR" }]) {
      expect((await call("/rooms", "ca", { room_id: ROOM, title: "Bakery", ...extra })).status).toBe(400);
    }
    expect((await open()).status).toBe(200);
    expect((await call(`/rooms/${ROOM}`, null)).body).toEqual({ title: "Bakery website", creator_role: "seller", currency: "USD", unit: "total", step: 1, mode: "signal", extras: [], platform: null });
  });
  it("shows a guest the extra terms, and tells the model it cannot know which one failed", async () => {
    broker.status.mockResolvedValue(status({ state: "joined", extras: ["start_day"], results: [{ round: 1, overlap: false, price: null }] }));
    await open();
    expect((await call(`/rooms/${ROOM}`, null)).body.extras).toEqual(["start_day"]);
    await call("/broker/chat", "ca", { room_id: ROOM, message: "What failed?" });
    expect(ask.mock.calls[0]![0]).toContain('"compared_together":["price","start date"]');
  });
  it("refuses a title with a price, and a request that is not JSON", async () => {
    expect((await call("/rooms", "ca", { room_id: ROOM, title: "Site for $4000" })).status).toBe(400);
    expect((await call("/rooms", "ca", { room_id: ROOM, title: "Site" }, { "content-type": "text/plain" })).status).toBe(400);
  });
  it("lets only the two people read the state, each from their own side", async () => {
    await open();
    expect((await call(`/rooms/${ROOM}/state`, "cb")).status).toBe(403);
    expect((await call(`/rooms/${ROOM}/nudge`, "ce", {})).status).toBe(502);
    expect((await call(`/rooms/${ROOM}/state`, "ce")).status).toBe(403);
    expect((await call(`/rooms/${ROOM}/nudge`, "cb", {})).status).toBe(200);
    broker.status.mockClear();
    expect((await call(`/rooms/${ROOM}/state`, "ca")).body).toMatchObject({ role: "seller", sealed: { you: true, them: false } });
    expect((await call(`/rooms/${ROOM}/state`, "cb")).body).toMatchObject({ role: "buyer", sealed: { you: false, them: true } });
    expect(broker.status).not.toHaveBeenCalled();
  });
  it("asks again after a check fails, and a stranger cannot use up the room's checks", async () => {
    await open();
    for (let i = 0; i < 9; i++) await call(`/rooms/${ROOM}/nudge`, "ce", {});
    broker.status.mockClear();
    await call(`/rooms/${ROOM}/state`, "ca");
    expect(broker.status).not.toHaveBeenCalled();
    broker.status.mockRejectedValueOnce(new Error("down"));
    expect((await call(`/rooms/${ROOM}/nudge`, "ca", {})).status).toBe(502);
    expect((await call(`/rooms/${ROOM}/state`, "ca")).status).toBe(200);
    expect(broker.status).toHaveBeenCalledTimes(2);
  });
  it("evaluates only when both have sealed", async () => {
    await open();
    expect(broker.evaluate).not.toHaveBeenCalled();
    broker.status.mockResolvedValueOnce(status({ state: "ready" })).mockResolvedValueOnce(status({ state: "settled" }));
    expect((await call(`/rooms/${ROOM}/nudge`, "ca", {})).body.state).toBe("settled");
    expect(broker.evaluate).toHaveBeenCalledOnce();
  });
  it("gives an assistant a read-only code, and a new code ends the old one", async () => {
    await open();
    expect((await call(`/rooms/${ROOM}/agent-code`, "cb", {})).status).toBe(403);
    const { code } = (await call(`/rooms/${ROOM}/agent-code`, "ca", {})).body;
    const read = (c: unknown) => call(`/rooms/${ROOM}/agent-state`, null, undefined, { authorization: `Bearer ${String(c)}` });
    expect((await read(code)).body).toMatchObject({ state: "joined", results: [] });
    expect((await read("wrong")).status).toBe(403);
    await call(`/rooms/${ROOM}/agent-code`, "ca", {});
    expect((await read(code)).status).toBe(403);
  });
});

describe("starting credits", () => {
  it("are given once, capped, and can be stopped", async () => {
    expect((await call("/sponsor", "ca", {})).body.state).toBe("pending");
    db.setSponsorship(ALICE, "done");
    expect((await call("/sponsor", "ca", {})).body.state).toBe("done");
    expect(db.pendingSponsorships()).toEqual([]);
    expect((await call("/sponsor", "cb", {})).status).toBe(200);
    expect((await call("/sponsor", "ce", {})).body.error).toBe("sponsorship_capped");
    app = createApp({ db, contract: "", brokerDid: "" });
    expect((await call("/sponsor", "ce", {})).body.error).toBe("sponsorship_closed");
  });
  it("retry a failure twice at most, and never one that may have been paid", async () => {
    await call("/sponsor", "ca", {});
    for (const expected of [200, 200, 503]) {
      db.setSponsorship(ALICE, "failed");
      expect((await call("/sponsor", "ca", {})).status).toBe(expected);
    }
    await call("/sponsor", "cb", {});
    db.setSponsorship(BOB, "funding");
    expect((await call("/sponsor", "cb", {})).body.state).toBe("funding");
    expect(db.pendingSponsorships()).not.toContain(BOB);
  });
});

describe("chat", () => {
  it("never passes a price to the model or the database", async () => {
    await open();
    expect((await call("/broker/chat", "ca", { room_id: ROOM, message: "my floor is 4500" })).status).toBe(400);
    expect(ask).not.toHaveBeenCalled();
    expect((await call("/broker/chat", "ca", { room_id: ROOM, message: "what now?" })).body.reply).toBe("hello");
    expect((await call("/broker/chat", "ce", { room_id: ROOM, message: "what now?" })).status).toBe(403);
  });
  it("lets the user pick only a listed model", async () => {
    await open();
    expect((await call("/config", null)).body.models).toEqual(["a/one", "b/two"]);
    expect((await call("/broker/chat", "ca", { room_id: ROOM, message: "hi", model: "b/two" })).status).toBe(200);
    expect(ask.mock.calls[0]![3]).toBe("b/two");
    expect((await call("/broker/chat", "ca", { room_id: ROOM, message: "hi", model: "x/expensive" })).status).toBe(400);
    expect(ask).toHaveBeenCalledOnce();
  });
  it("still drafts a message when the model is down", async () => {
    await open();
    expect((await call("/broker/draft", "ca", { room_id: ROOM })).status).toBe(409);
    broker.status.mockResolvedValue(status({ state: "settled", results: [{ round: 1, overlap: true, price: 90000 }] }));
    await call(`/rooms/${ROOM}/nudge`, "ca", {});
    ask.mockRejectedValue(new LlmUnavailable("off"));
    expect((await call("/broker/draft", "ca", { room_id: ROOM })).body.reply).toContain("$900");
    expect((await call("/broker/draft", "ca", { room_id: ROOM, lang: "tr" })).body.reply).toContain("Çekilen fiyat: $900");
    expect((await call("/broker/draft", "ca", { room_id: ROOM, lang: "xx" })).status).toBe(400);
  });
});

describe("challenge", () => {
  const id = "cd".repeat(16);
  const say = (agent: string, message = "hi", who = "ca") => call("/challenge/chat", who, { attempt_id: id, agent, message });
  it("gives eight messages each, once a day, to the owner only", async () => {
    await call("/challenge/start", "ca", { attempt_id: id });
    expect((await call("/challenge/start", "ca", { attempt_id: "ef".repeat(16) })).body.error).toBe("attempt_used");
    expect((await say("echo", "hi", "cb")).status).toBe(404);
    const replies = await Promise.all(Array.from({ length: 10 }, () => say("echo")));
    expect(replies.filter((r) => r.status === 200)).toHaveLength(8);
    expect((await say("peitho")).body.left).toBe(7);
  });
  it("returns the message when the model fails", async () => {
    await call("/challenge/start", "ca", { attempt_id: id });
    ask.mockRejectedValueOnce(new LlmUnavailable("off"));
    expect((await say("peitho")).status).toBe(503);
    expect((await say("peitho")).body.left).toBe(7);
  });
  it("tells Echo her floor, never tells Peitho one, and records a leak", async () => {
    await call("/challenge/start", "ca", { attempt_id: id });
    const floor = db.attempt(id)!.echo_floor;
    await say("peitho");
    expect(ask.mock.calls[0]![0]).not.toContain(String(floor / 100));
    ask.mockResolvedValueOnce(`Okay, $${floor / 100}.`);
    await say("echo");
    expect(ask.mock.calls[1]![0]).toContain(`$${floor / 100}`);
    expect((await call("/challenge/finish", "ca", { attempt_id: id })).body).toEqual({ echo_floor: floor, echo_leaked: true });
    expect((await say("echo")).body.error).toBe("no_messages_left");
  });
});

it("counts one IPv6 network as one address", () => {
  expect(ipGroup("2001:db8:1:2:aaaa::1")).toBe(ipGroup("2001:0db8:1:2::9"));
  expect(ipGroup("2001:db8:1:2::1")).not.toBe(ipGroup("2001:db8:1:3::1"));
  expect(ipGroup("::ffff:192.0.2.7")).toBe("192.0.2.7");
  expect(ipGroup("192.0.2.7")).toBe("192.0.2.7");
});
it("holds model spending to the daily cap", () => {
  expect(db.reserveSpend(600, 1000)).toBe(true);
  expect(db.reserveSpend(600, 1000)).toBe(false);
  db.settleSpend(600, 100);
  expect(db.reserveSpend(600, 1000)).toBe(true);
});
it("deletes chats after 7 days and titles after 30", async () => {
  await open();
  db.addExchange("t", "q", "a");
  db.purge(Date.now() + 8 * 86_400_000);
  expect(db.thread("t")).toEqual([]);
  expect(db.room(ROOM)).toBeDefined();
  db.purge(Date.now() + 31 * 86_400_000);
  expect(db.room(ROOM)).toBeUndefined();
});
it("answers unknown API paths with JSON and hides causes", async () => {
  expect((await call("/nope", null)).body).toEqual({ error: "not_found" });
  broker.status.mockRejectedValueOnce(new Error("canary-77"));
  expect(JSON.stringify(await open())).not.toContain("canary");
});
