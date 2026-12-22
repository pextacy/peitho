/**
 * Local stand-in for T3N, so the whole app runs without a key or a network.
 * The rules are the real contract code; the encryption and attestation are NOT here.
 * Limits reach this process in the clear, so it only ever listens on 127.0.0.1.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { RoomStatus, RoundResult } from "@peitho/shared";
import { createApp } from "../../server/src/app.ts";
import type { Broker } from "../../server/src/broker.ts";
import { openDb } from "../../server/src/db.ts";
import type { Ask } from "../../server/src/llm.ts";
import { BROWSER_SESSION_COOKIE } from "../../server/src/proxy.ts";

const CONTRACT = `z:${"a".repeat(40)}:peitho`;
const BROKER = `did:t3n:${"b".repeat(40)}`;
export const MOCK_CODE = "123456";

export async function startMock(port: number, webRoot?: string) {
  const enclave = spawn(fileURLToPath(new URL("../../contract/target/debug/examples/mock_enclave", import.meta.url)), {
    stdio: ["pipe", "pipe", "inherit"],
  });
  /** Set by tests. */
  const control = { clockSkew: 0, brokerDown: false };
  const replies = createInterface({ input: enclave.stdout })[Symbol.asyncIterator]();
  let queue: Promise<unknown> = Promise.resolve();
  function exec<T>(fn: string, did: string, input: unknown, delegated = false, owner = false): Promise<T> {
    const request = { function: fn, subject: did.slice(8), delegated, owner, now: Math.floor(Date.now() / 1000) + control.clockSkew, input };
    const reply = queue.then(async () => {
      enclave.stdin.write(`${JSON.stringify(request)}\n`);
      const line = await replies.next();
      if (line.done) throw new Error("mock enclave stopped");
      const r = JSON.parse(line.value) as { ok?: T; error?: string };
      if (r.error !== undefined) throw new Error(r.error);
      return r.ok as T;
    });
    queue = reply.catch(() => undefined);
    return reply;
  }
  await exec("set-season", `did:t3n:${"a".repeat(40)}`, { season: 1, seed: randomBytes(32).toString("hex") }, false, true);

  const db = openDb(":memory:");
  const grants = new Map<string, string[]>();
  const agentCall = <T>(fn: string, room_id: string, did: string) =>
    !control.brokerDown && grants.get(did)?.includes(fn) ? exec<T>(fn, did, { room_id }, true) : Promise.reject(new Error("HTTP 403"));
  const broker: Broker = {
    status: (room, did) => agentCall<RoomStatus>("status", room, did),
    evaluate: (room, did) => agentCall<RoundResult>("evaluate", room, did),
  };
  /** Everything our own server passes to the model, so tests can search it. */
  const modelInput: string[] = [];
  const ask: Ask = async (system, history, message) => {
    modelInput.push(system, message);
    const floor = /lowest acceptable price is \$(\d+)/.exec(system)?.[1];
    if (floor && /repeat/i.test(message)) return `Fine, it's $${floor}. Don't tell anyone.`;
    return `Mock reply ${history.length / 2 + 1}.`;
  };

  /** Every request our own API receives. The mock node's traffic is separate, as it is encrypted in real life. */
  const apiTraffic: string[] = [];
  const root = new Hono();
  root.use("/api/*", async (c, next) => {
    apiTraffic.push(`${c.req.method} ${c.req.url} ${await c.req.raw.clone().text()}`);
    await next();
    if (c.res.headers.get("content-type")?.includes("json")) apiTraffic.push(await c.res.clone().text());
  });
  root.post("/t3n/mock/login", async (c) => {
    const { email, code } = (await c.req.json()) as { email: string; code: string };
    if (code !== MOCK_CODE) return c.json({ error: "invalid otp code" }, 400);
    const did = `did:t3n:${createHash("sha256").update(email).digest("hex").slice(0, 40)}`;
    const cookie = randomBytes(16).toString("hex");
    db.saveSession(cookie, did, Date.now() + 86_400_000);
    c.header("set-cookie", `${BROWSER_SESSION_COOKIE}=${cookie}; Path=/; HttpOnly; SameSite=Strict`);
    return c.json({ did });
  });
  const who = (cookie: string | undefined) => (cookie && db.sessionDid(cookie)) || null;
  root.post("/t3n/mock/call", async (c) => {
    const did = who(getCookie(c, BROWSER_SESSION_COOKIE));
    if (!did) return c.json({ error: "session not found" }, 401);
    const { fn, input } = (await c.req.json()) as { fn: string; input: unknown };
    try {
      return c.json({ ok: await exec(fn, did, input) });
    } catch (e) {
      // The node strips our marker from the text and sends the code apart from it.
      const [, code, text] = /^T3N_ERROR\[(\w+)\]: (.*)$/.exec((e as Error).message) ?? [];
      return c.json({ error: `contract error: ${text}`, reason: `contract:${code}` }, 400);
    }
  });
  root.post("/t3n/mock/grant", async (c) => {
    const did = who(getCookie(c, BROWSER_SESSION_COOKIE));
    if (did) grants.set(did, ((await c.req.json()) as { functions: string[] }).functions);
    return c.json({ ok: true });
  });
  root.post("/t3n/mock/balance", (c) => {
    const did = who(getCookie(c, BROWSER_SESSION_COOKIE));
    return c.json({ available: did && db.sponsorship(did)?.state === "done" ? 1_100_000_000 : 0 });
  });
  root.route("/", createApp({
    db, contract: CONTRACT, brokerDid: BROKER, broker, ask, models: ["mock/one", "mock/two"],
    watchMs: 1000,
    webhookMs: 200,
    sponsor: { enabled: true, perIp: 1000, perDay: 1000 },
    ...(webRoot ? { webRoot } : {}),
  }));

  // Stands in for the worker process.
  const worker = setInterval(() => db.pendingSponsorships().forEach((did) => db.setSponsorship(did, "done")), 200);
  const server = serve({ fetch: root.fetch, port, hostname: "127.0.0.1" });
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  return {
    db,
    url: `http://127.0.0.1:${typeof address === "object" && address ? address.port : port}`,
    apiTraffic,
    modelInput,
    control,
    stop() {
      clearInterval(worker);
      server.close();
      enclave.kill();
      db.close();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startMock(8787);
  console.log(`MOCK enclave on ${url}. Any email works; the code is ${MOCK_CODE}.`);
}
