import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";
import { UPSTREAM } from "../src/proxy.js";

function setup(respond: () => Response = () => new Response("{}")) {
  const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => respond());
  return { fetchImpl, app: createApp({ db: openDb(":memory:"), brokerDid: "", contract: "", fetchImpl }) };
}

const sentHeaders = (f: ReturnType<typeof setup>["fetchImpl"]) =>
  new Headers(f.mock.calls[0]![1].headers);

describe("/t3n proxy", () => {
  it("forwards an allowed call with its query and body", async () => {
    const { app, fetchImpl } = setup();
    await app.request("/t3n/status?attestation=1");
    await app.request("/t3n/api/rpc", { method: "POST", body: "sealed-bytes" });
    expect(fetchImpl.mock.calls[0]![0]).toBe(`${UPSTREAM}/status?attestation=1`);
    expect(fetchImpl.mock.calls[1]![0]).toBe(`${UPSTREAM}/api/rpc`);
    const body = fetchImpl.mock.calls[1]![1].body as ArrayBuffer;
    expect(new TextDecoder().decode(body)).toBe("sealed-bytes");
  });

  it.each([
    ["POST", "/t3n/api/invoke"],
    ["GET", "/t3n/api/rpc"],
    ["DELETE", "/t3n/status"],
    ["GET", "/t3n//evil.example/status"],
    ["GET", "/t3n/@evil.example/status"],
    ["GET", "/t3n/api/%2e%2e/admin"],
    ["GET", "/t3n"],
  ])("refuses %s %s", async (method, path) => {
    const { app, fetchImpl } = setup();
    expect((await app.request(path, { method })).status).toBe(404);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends only allowed headers and renamed cookies upstream", async () => {
    const { app, fetchImpl } = setup();
    await app.request("/t3n/api/rpc", {
      method: "POST",
      body: "x",
      headers: {
        "content-type": "application/json",
        "session-id": "abc",
        authorization: "Bearer secret",
        "x-forwarded-for": "1.2.3.4",
        cookie: "app=private; t3n_GCLB=node3; t3n_sid=a=b",
      },
    });
    const sent = sentHeaders(fetchImpl);
    expect(sent.get("session-id")).toBe("abc");
    expect(sent.get("cookie")).toBe("GCLB=node3; sid=a=b");
    expect(sent.get("authorization")).toBeNull();
    expect(sent.get("x-forwarded-for")).toBeNull();
  });

  it("passes every cookie back, scoped to the proxy, and never caches", async () => {
    const { app } = setup(() => {
      const r = new Response("{}", {
        headers: { "session-id": "s1", "cache-control": "public, max-age=60" },
      });
      r.headers.append("set-cookie", 'GCLB="n1"; Path=/; HttpOnly; Domain=terminal3.io');
      r.headers.append("set-cookie", "sid=2; Path=/; Max-Age=60");
      return r;
    });
    const res = await app.request("/t3n/api/rpc", {
      method: "POST",
      body: "x",
      headers: { "x-forwarded-proto": "https" },
    });
    expect(res.headers.getSetCookie()).toEqual([
      't3n_GCLB="n1"; Path=/t3n; HttpOnly; SameSite=Strict; Secure',
      "t3n_sid=2; Max-Age=60; Path=/t3n; HttpOnly; SameSite=Strict; Secure",
    ]);
    expect(res.headers.get("session-id")).toBe("s1");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("keeps upstream error statuses", async () => {
    const { app } = setup(() => new Response('{"error":"x"}', { status: 401 }));
    expect((await app.request("/t3n/status")).status).toBe(401);
  });

  it("does not follow redirects", async () => {
    const { app } = setup(() => new Response(null, { status: 302, headers: { location: "https://evil.example" } }));
    expect((await app.request("/t3n/status")).status).toBe(502);
  });

  it("refuses large bodies", async () => {
    const { app, fetchImpl } = setup();
    const res = await app.request("/t3n/api/rpc", { method: "POST", body: "x".repeat(1024 * 1024 + 1) });
    expect(res.status).toBe(413);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("hides the cause and logs nothing when the node is unreachable", async () => {
    const spies = (["log", "error", "warn", "info"] as const).map((m) => vi.spyOn(console, m));
    const { app } = setup(() => {
      throw new Error("canary-1234");
    });
    const res = await app.request("/t3n/api/rpc", { method: "POST", body: "canary-1234" });
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("canary");
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
