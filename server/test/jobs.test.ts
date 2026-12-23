import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityEntry } from "@terminal3/t3n-sdk";
import type { RoomStatus } from "@peitho/shared";
import { createRooms, type Broker } from "../src/broker.js";
import { openDb, type Db, type RoomRow } from "../src/db.js";
import { readLog, sponsor, topUp } from "../src/jobs.js";
import { LlmUnavailable, createAsk } from "../src/llm.js";

const ANN = `did:t3n:${"a".repeat(40)}`;
let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
});
afterEach(() => vi.useRealTimers());

describe("sponsoring", () => {
  const client = (add: () => Promise<unknown>, fund: () => Promise<unknown>) => ({ addOrganisationMember: vi.fn(add), fundAgent: vi.fn(fund) });
  const run = async (c: ReturnType<typeof client>) => {
    db.requestSponsorship(ANN, "ip", { perIp: 9, perDay: 9 });
    await sponsor(db, c as never, "org", ANN, 5);
    return db.sponsorship(ANN)?.state;
  };
  const ok = async () => ({});
  const no = (message: string) => async () => Promise.reject(new Error(message));
  it("joins, then funds once", async () => {
    const c = client(ok, ok);
    expect(await run(c)).toBe("done");
    expect(c.fundAgent).toHaveBeenCalledExactlyOnceWith(ANN, 5, expect.anything());
    expect(db.pendingSponsorships()).toEqual([]);
  });
  it("funds someone who is already a member", async () => expect(await run(client(no("already a member"), ok))).toBe("done"));
  it("does not pay when joining fails", async () => {
    const c = client(no("not registered"), ok);
    expect(await run(c)).toBe("failed");
    expect(c.fundAgent).not.toHaveBeenCalled();
  });
  it("says when the account has no profile yet, in the node's own words of 23 Dec 2026", async () => {
    const c = client(no("RPC Error: input: user_did aa does not exist — can't attribute a non-user"), ok);
    expect(await run(c)).toBe("no_profile");
    expect(c.fundAgent).not.toHaveBeenCalled();
    expect(db.retrySponsorship(ANN)).toBe(true);
    expect(db.pendingSponsorships()).toEqual([ANN]);
  });
  it("never repeats a transfer that may have gone through", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await run(client(ok, no("timeout")))).toBe("funding");
    expect(db.pendingSponsorships()).toEqual([]);
  });
});

it("sends extra credits once, and does not repeat one that may have gone through", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const ready = { title: "Logo", creator_role: "seller", currency: "USD", unit: "total", step: 1, mode: "signal", extras: [] } as const;
  db.requestSponsorship(ANN, "ip", { perIp: 9, perDay: 9 });
  db.setSponsorship(ANN, "done");
  db.addRoom("r", { ...ready, extras: [] }, ANN);
  for (const [fund, state] of [[async () => ({}), "done"], [async () => Promise.reject(new Error("timeout")), "funding"]] as const) {
    db.requestTopup(ANN, 9);
    const fundAgent = vi.fn(fund);
    await topUp(db, { fundAgent } as never, db.pendingTopups()[0]!, 300);
    expect(fundAgent).toHaveBeenCalledExactlyOnceWith(ANN, 300, expect.anything());
    expect(db.topupState(ANN)).toBe(state);
    expect(db.pendingTopups()).toEqual([]);
  }
});

it("reads the activity log until next_seq is null, past short and empty pages", async () => {
  const entry = (seq_no: number) => ({ seq_no }) as ActivityEntry;
  const pages = [{ entries: [entry(9)], next_seq: 9 }, { entries: [], next_seq: 5 }, { entries: [entry(4)], next_seq: null }];
  const getActivityLog = vi.fn(async (_options?: unknown) => pages.shift()!);
  expect((await readLog({ getActivityLog } as never, "z:x:peitho")).map((e) => e.seq_no)).toEqual([9, 4]);
  expect(getActivityLog.mock.calls.map(([o]) => (o as { before_seq?: number }).before_seq)).toEqual([undefined, 9, 5]);
});

it("stops at a cursor of 0 instead of starting over", async () => {
  const getActivityLog = vi.fn(async (o: { before_seq?: number }) => ({ entries: [], next_seq: o.before_seq === 0 ? null : 0 }));
  await readLog({ getActivityLog } as never, "z:x:peitho");
  expect(getActivityLog).toHaveBeenCalledTimes(2);
});

describe("watching rooms", () => {
  const base: RoomStatus = {
    state: "joined", role: "seller", currency: "USD", unit: "total", step: 1, mode: "signal", extras: [], round: 1,
    sealed: { you: true, them: false }, results: [], expires_at: 0,
  };
  const room = { id: "r", creator_did: ANN, creator_role: "seller" } as RoomRow;
  const setup = (over: Partial<RoomStatus> = {}) => {
    vi.useFakeTimers();
    const status = vi.fn<Broker["status"]>(async () => ({ ...base, expires_at: Date.now() / 1000 + 3600, ...over }));
    const evaluate = vi.fn<Broker["evaluate"]>(async () => ({ round: 1, overlap: true, price: null }));
    return { status, evaluate, rooms: createRooms({ status, evaluate }) };
  };
  it("evaluates a room that became ready after the last request", async () => {
    const { rooms, status, evaluate } = setup();
    await rooms.view(room, ANN);
    status.mockResolvedValueOnce({ ...base, state: "ready" }).mockResolvedValueOnce({ ...base, state: "settled" });
    vi.advanceTimersByTime(30_000);
    await rooms.view(room, ANN);
    vi.advanceTimersByTime(30_000);
    await rooms.watch(60_000);
    expect(evaluate).toHaveBeenCalledOnce();
    expect((await rooms.view(room, ANN)).state).toBe("settled");
    vi.advanceTimersByTime(60_000);
    status.mockClear();
    await rooms.watch(60_000);
    expect(status).not.toHaveBeenCalled();
  });
  it("spends nothing on rooms nobody is looking at, or where nobody has sealed", async () => {
    const away = setup();
    await away.rooms.view(room, ANN);
    vi.advanceTimersByTime(61_000);
    await away.rooms.watch(60_000);
    expect(away.status).toHaveBeenCalledOnce();
    const idle = setup({ sealed: { you: false, them: false } });
    await idle.rooms.view(room, ANN);
    vi.advanceTimersByTime(59_000);
    await idle.rooms.watch(1);
    expect(idle.status).toHaveBeenCalledOnce();
  });
  it("looks every interval, although each look ends a little after the tick", async () => {
    const { rooms, status } = setup();
    await rooms.view(room, ANN);
    status.mockImplementation(async () => (vi.advanceTimersByTime(300), { ...base, expires_at: Date.now() / 1000 + 3600 }));
    for (const wait of [60_000, 59_650, 59_650]) {
      vi.advanceTimersByTime(wait - 1_000);
      await rooms.view(room, ANN);
      vi.advanceTimersByTime(1_000);
      await rooms.watch(60_000);
    }
    expect(status).toHaveBeenCalledTimes(4);
  });
  it("does not let rooms that fail hold up the others", async () => {
    const { rooms, status } = setup();
    const ids = ["bad", "good"];
    for (const id of ids) await rooms.view({ ...room, id }, ANN);
    status.mockClear();
    status.mockImplementation(async (id) => (id === "bad" ? Promise.reject(new Error("403")) : { ...base, expires_at: Date.now() / 1000 + 3600 }));
    vi.advanceTimersByTime(50_000);
    for (const id of ids) await rooms.view({ ...room, id }, ANN);
    vi.advanceTimersByTime(5_000);
    await rooms.watch(50_000, 1);
    vi.advanceTimersByTime(1_000);
    await rooms.watch(50_000, 1);
    expect(status.mock.calls.map(([id]) => id)).toEqual(ids);
  });
  it("keeps the newest answer when an older request finishes last", async () => {
    const { rooms, status } = setup();
    let finish = (_: RoomStatus) => {};
    status.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const slow = rooms.check("r", ANN);
    status.mockResolvedValueOnce({ ...base, state: "settled", role: "buyer" });
    await rooms.check("r", "other");
    finish(base);
    expect(await slow).toMatchObject({ state: "settled", role: "seller" });
    expect((await rooms.view(room, ANN)).state).toBe("settled");
  });
  it("reads the answer when the other page's request evaluated first", async () => {
    const { rooms, status, evaluate } = setup();
    evaluate.mockRejectedValue(new Error("conflict"));
    status.mockResolvedValueOnce({ ...base, state: "ready" }).mockResolvedValueOnce({ ...base, state: "settled" });
    expect((await rooms.check("r", ANN)).state).toBe("settled");
    status.mockResolvedValue({ ...base, state: "ready" });
    await expect(rooms.check("r2", ANN)).rejects.toThrow("conflict");
  });
  it("asks again once a saved room has expired", async () => {
    const { rooms, status } = setup();
    await rooms.view(room, ANN);
    vi.advanceTimersByTime(3_601_000);
    status.mockResolvedValueOnce({ ...base, state: "expired" });
    expect((await rooms.view(room, ANN)).state).toBe("expired");
  });
});

describe("model calls", () => {
  const usage = { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 };
  const make = (reply: object, status = 200, dailyCapUsd = 1) => {
    const requests: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
    const ask = createAsk(db, {
      apiKey: "test", baseUrl: "https://llm.example/v1/", models: ["a/one", "b/two"], dailyCapUsd, inputUsdPerMTok: 4, outputUsdPerMTok: 20,
      fetch: async (url, init) => {
        requests.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) as Record<string, unknown> });
        return Response.json(reply, { status });
      },
    });
    return { ask, requests };
  };
  const message = (content: string | null, over: object = {}) => ({ choices: [{ message: { content }, finish_reason: "stop", ...over }], usage });
  const spent = () => {
    let n = 0;
    while (!db.reserveSpend(0, n)) n += 100;
    return n;
  };
  it("asks a second time when the service hangs, and only then", async () => {
    let calls = 0;
    const stopped: number[] = [];
    const ask = createAsk(db, {
      apiKey: "test", baseUrl: "https://llm.example/v1", models: ["a/one"], dailyCapUsd: 1, inputUsdPerMTok: 4, outputUsdPerMTok: 20, secondAskMs: 20,
      fetch: (_url, init) => {
        const n = ++calls;
        if (n !== 1) return Promise.resolve(Response.json(message("hi")));
        return new Promise((_, reject) => init.signal!.addEventListener("abort", () => (stopped.push(n), reject(new Error("stopped")))));
      },
    });
    expect(await ask("s", [], "hello")).toBe("hi");
    expect([calls, stopped]).toEqual([2, [1]]);
    expect(await ask("s", [], "hello")).toBe("hi");
    expect(calls).toBe(3);
  });
  it("asks the other model once when the service is overloaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { ask, requests } = make({}, 503);
    await expect(ask("s", [], "m")).rejects.toBeInstanceOf(LlmUnavailable);
    expect(requests.map((r) => r.body.model)).toEqual(["a/one", "b/two"]);
  });
  it("goes through every model when quotas run out, and a refused request costs nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const before = spent();
    const tried: unknown[] = [];
    const ask = createAsk(db, {
      apiKey: "test", baseUrl: "https://llm.example/v1", models: ["a/one", "b/two", "c/three"], dailyCapUsd: 1, inputUsdPerMTok: 4, outputUsdPerMTok: 20,
      fetch: async (_url, init) => {
        const { model } = JSON.parse(String(init.body)) as { model: string };
        tried.push(model);
        return model === "a/one" ? Response.json({ ...message("hi"), usage: { prompt_tokens: 0 } }) : Response.json({}, { status: 429 });
      },
    });
    expect(await ask("s", [], "hello", "b/two")).toBe("hi");
    expect(tried).toEqual(["b/two", "c/three", "a/one"]);
    expect(spent()).toBe(before);
  });
  it("sends OpenRouter's format, with the picked model or the first", async () => {
    const { ask, requests } = make(message(" Hi "));
    expect(await ask("sys", [{ role: "user", text: "a" }, { role: "assistant", text: "b" }], "c")).toBe("Hi");
    await ask("sys", [], "c", "b/two");
    expect(requests[0]!.url).toBe("https://llm.example/v1/chat/completions");
    expect(requests[0]!.headers.get("authorization")).toBe("Bearer test");
    expect(requests[0]!.body).toMatchObject({
      model: "a/one", messages: [{ role: "system", content: "sys" }, { role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }],
    });
    expect(requests[1]!.body.model).toBe("b/two");
    await expect(ask("s", [], "m", "c/other")).rejects.toThrow("unknown model");
    expect(requests).toHaveLength(2);
  });
  it("handles a refusal, an empty reply and an API error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await make(message(null, { finish_reason: "content_filter" })).ask("s", [], "m")).toContain("can't help");
    await expect(make(message(null)).ask("s", [], "m")).rejects.toBeInstanceOf(LlmUnavailable);
    await expect(make({ error: { message: "bad key" } }, 401).ask("s", [], "m")).rejects.toThrow("did not answer");
  });
  it("counts the service's own cost, or tokens with hidden thinking", async () => {
    await make({ ...message("x"), usage: { ...usage, cost: 0.0005 } }).ask("s", [], "m");
    expect(spent()).toBe(500);
    // 100 in, 60 out of which 50 are thinking: 400 + 1200.
    await make({ ...message("x"), usage: { ...usage, total_tokens: 160 } }).ask("s", [], "m");
    expect(spent()).toBe(2100);
  });
  it("reserves for text that costs more than one token a character", async () => {
    const { ask, requests } = make(message("x"), 200, 0.0426);
    await expect(ask("s", [], "価".repeat(500))).rejects.toThrow("cap");
    expect(requests).toHaveLength(0);
  });
  it("settles the day that reserved, even after midnight", () => {
    db.reserveSpend(600, 1000, "2026-12-22");
    db.reserveSpend(600, 1000, "2026-12-23");
    db.settleSpend(600, 100, "2026-12-22");
    expect(db.reserveSpend(900, 1000, "2026-12-22")).toBe(true);
    expect(db.reserveSpend(600, 1000, "2026-12-23")).toBe(false);
  });
  it("makes no request once the cap is reached", async () => {
    const { ask, requests } = make(message("x"), 200, 0.001);
    await expect(ask("s", [], "m")).rejects.toThrow("cap");
    expect(requests).toHaveLength(0);
  });
});
