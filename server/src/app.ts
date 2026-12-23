import { randomBytes, randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { join } from "node:path";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { z } from "zod";
import {
  MESSAGES_PER_AGENT, attemptBody, challengeChatBody, chatBody, createRoomBody, draftBody, feedbackBody, platformId, platformRef, roomId,
  type MyRoom, type PublicTerms, type RoomStatus, type Traction,
} from "@peitho/shared";
import { createRooms, type Broker } from "./broker.js";
import { hash, type Db, type RoomRow } from "./db.js";
import { LlmUnavailable, brokerSystem, draftPrompt, draftTemplate, echoSystem, leaked, peithoSystem, type Ask } from "./llm.js";
import { parseSeasons } from "./traction.js";
import { deliverWebhooks } from "./webhooks.js";
import { BROWSER_SESSION_COOKIE, createProxy, type FetchImpl } from "./proxy.js";

export interface AppOptions {
  db: Db;
  /** `z:<tenant>:peitho`, or empty until the contract is registered. */
  contract: string;
  brokerDid: string;
  broker?: Broker | undefined;
  ask?: Ask | undefined;
  /** Models a user may pick from. The first is the default. */
  models?: string[];
  sponsor?: { enabled: boolean; perIp: number; perDay: number };
  /** Read the client address from the last X-Forwarded-For entry, or from X-Real-IP. Only behind a proxy that sets it. */
  trustProxy?: boolean | "real-ip";
  webRoot?: string;
  /** docs/seasons.md: the published seed hashes. No seasons are listed when absent. */
  seasonsFile?: string;
  /** How often the broker looks again at rooms people are waiting in. Off when absent. */
  watchMs?: number;
  /** How often to send platform webhooks. Off when absent. */
  webhookMs?: number;
  fetchImpl?: FetchImpl;
}

const fail = (status: 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503, code: string): never => {
  throw new HTTPException(status, { res: Response.json({ error: code }, { status }) });
};

/** One IPv6 customer usually holds a whole /64, so its addresses count as one. */
export function ipGroup(ip: string): string {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) return v4;
  if (isIP(ip) !== 6) return ip;
  const [head = "", tail = ""] = ip.split("::");
  const [left, right] = [head, tail].map((part) => part.split(":").filter(Boolean)) as [string[], string[]];
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  return [...left, ...zeros, ...right].slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":");
}

export function createApp(options: AppOptions) {
  const { db, contract, brokerDid, broker, ask, webRoot } = options;
  const models = options.models ?? [];
  const sponsor = options.sponsor ?? { enabled: false, perIp: 0, perDay: 0 };
  const rooms = broker ? createRooms(broker, (id, status) => db.noteStatus(id, status)) : null;
  if (rooms && options.watchMs) {
    const every = options.watchMs;
    setInterval(() => void rooms.watch(every), every).unref();
  }
  if (options.webhookMs) setInterval(() => void deliverWebhooks(db).catch(() => console.error("Webhook delivery failed")), options.webhookMs).unref();
  const app = new Hono();

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        // The SDK compiles WebAssembly. Nothing may be sent to another origin.
        scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        connectSrc: ["'self'", "data:"],
        formAction: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
      },
      referrerPolicy: "no-referrer",
    }),
  );
  // Replies never carry a cause, and nothing about a request is logged.
  app.onError((e, c) => (e instanceof HTTPException ? e.getResponse() : c.json({ error: "server_error" }, 500)));

  app.route("/t3n", createProxy(options.fetchImpl, (cookie, did, expiresAt) => void db.saveSession(cookie, did, expiresAt)));

  const api = new Hono();
  api.use(bodyLimit({ maxSize: 8 * 1024, onError: (c) => c.json({ error: "body_too_large" }, 413) }));
  api.use(async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  const hits = new Map<string, { n: number; reset: number }>();
  function limit(key: string, max: number, seconds: number) {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    const entry = hits.get(key);
    if (!entry || entry.reset < now) hits.set(key, { n: 1, reset: now + seconds * 1000 });
    else if (++entry.n > max) fail(429, "slow_down");
  }
  function clientIp(c: Context): string {
    const forwarded =
      options.trustProxy === "real-ip" ? c.req.header("x-real-ip")?.trim()
      : options.trustProxy ? c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() : undefined;
    if (forwarded) return ipGroup(forwarded);
    try {
      return ipGroup(getConnInfo(c).remote.address ?? "unknown");
    } catch {
      return "unknown";
    }
  }
  const signedIn = (c: Context): string => {
    const cookie = getCookie(c, BROWSER_SESSION_COOKIE);
    return (cookie && db.sessionDid(cookie)) || fail(401, "sign_in");
  };
  async function body<T>(c: Context, schema: z.ZodType<T, unknown>): Promise<T> {
    // A JSON content type forces a CORS preflight, which we never approve.
    if (!c.req.header("content-type")?.startsWith("application/json")) fail(400, "invalid_input");
    const parsed = schema.safeParse(await c.req.json().catch(() => null));
    return parsed.success ? parsed.data : fail(400, "invalid_input");
  }
  const knownModel = (model: string | undefined) => (model === undefined || models.includes(model) ? model : fail(400, "invalid_input"));
  const findRoom = (id: string): RoomRow => (roomId.safeParse(id).success && db.room(id)) || fail(404, "room_not_found");
  function partyRoom(id: string, did: string): RoomRow {
    const room = findRoom(id);
    return did === room.creator_did || did === room.guest_did ? room : fail(403, "not_party");
  }
  const needRooms = () => rooms ?? fail(503, "broker_unavailable");
  const viaBroker = <T>(call: Promise<T>): Promise<T> => call.catch(() => fail(502, "broker_failed"));

  api.get("/health", (c) => {
    const seen = db.workerSeenAt();
    return c.json({ ok: true, broker_out_of_credit: rooms?.outOfCredit() ?? false, worker_seen_secs: seen === null ? null : Math.max(0, Math.round((Date.now() - seen) / 1000)) });
  });
  api.get("/config", (c) => {
    const chat = Boolean(ask) && !db.isOff("chat");
    return c.json({ contract: contract || null, broker_did: brokerDid || null, chat, models: ask ? models : [] });
  });
  api.get("/me", (c) => c.json({ did: signedIn(c) }));
  api.post("/signout", (c) => {
    const cookie = getCookie(c, BROWSER_SESSION_COOKIE);
    if (cookie) db.dropSession(cookie);
    deleteCookie(c, BROWSER_SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  // ---- Starting credits ----

  api.get("/sponsor", (c) => c.json({ state: db.sponsorship(signedIn(c))?.state ?? "none" }));
  api.post("/sponsor", (c) => {
    const did = signedIn(c);
    limit(`sponsor:${did}`, 6, 60);
    const existing = db.sponsorship(did);
    if (!sponsor.enabled || db.isOff("sponsor")) fail(503, "sponsorship_closed");
    if (!existing) {
      if (db.requestSponsorship(did, clientIp(c), sponsor) === "capped") fail(429, "sponsorship_capped");
    } else if ((existing.state === "failed" || existing.state === "no_profile") && !db.retrySponsorship(did)) {
      fail(503, "sponsorship_failed");
    }
    return c.json({ state: db.sponsorship(did)?.state });
  });

  api.get("/sponsor/more", (c) => c.json({ state: db.topupState(signedIn(c)) ?? "none" }));
  api.post("/sponsor/more", (c) => {
    const did = signedIn(c);
    limit(`sponsor-more:${did}`, 6, 60);
    if (!sponsor.enabled || db.isOff("sponsor")) fail(503, "sponsorship_closed");
    const answer = db.requestTopup(did, sponsor.perDay);
    if (answer === "capped") fail(429, "sponsorship_capped");
    if (answer === "refused") fail(409, "insufficient_credit");
    return c.json({ state: db.topupState(did) });
  });

  // ---- Rooms ----

  api.post("/rooms", async (c) => {
    const did = signedIn(c);
    limit(`rooms:${did}`, 10, 3600);
    const { room_id, title, platform } = await body(c, createRoomBody);
    if (platform && !db.platform(platform.id)) fail(404, "platform_not_found");
    // The terms come from the contract, so the page a guest reads cannot differ from the sealed room.
    const s = await viaBroker(needRooms().check(room_id, did));
    const added = db.addRoom(room_id, { title, creator_role: s.role, currency: s.currency, unit: s.unit, step: s.step, mode: s.mode, extras: s.extras }, did, platform);
    if (!added && db.room(room_id)?.creator_did !== did) fail(409, "room_exists");
    db.noteStatus(room_id, s); // The check above ran before there was a row to update.
    return c.json({ ok: true });
  });
  api.get("/my/rooms", (c) => c.json({ rooms: db.myRooms(signedIn(c)) } satisfies { rooms: MyRoom[] }));
  api.post("/rooms/:id/remove", async (c) => {
    const did = signedIn(c);
    limit(`remove:${did}`, 30, 3600);
    const room = findRoom(c.req.param("id"));
    if (did !== room.creator_did) fail(403, "not_party");
    // Without our record the page can't open, so nobody could withdraw a number that is still sealed.
    // An answer deletes both seals for good, so a finished room needs no new look.
    const known = db.myRooms(did).find((r) => r.id === room.id)?.state;
    if (known !== "settled" && known !== "closed") {
      const s = await viaBroker(needRooms().check(room.id, did));
      if (s.sealed.you || s.sealed.them || s.state === "joined" || s.state === "ready") fail(409, "room_in_use");
    }
    db.removeRoom(room.id);
    rooms?.forget(room.id);
    return c.json({ ok: true });
  });
  // Open to people who never signed in: they are the ones who stop here.
  api.post("/rooms/:id/feedback", async (c) => {
    limit(`feedback:${clientIp(c)}`, 5, 3600);
    const { reason } = await body(c, feedbackBody);
    db.addFeedback(findRoom(c.req.param("id")).id, reason);
    return c.json({ ok: true });
  });
  api.get("/rooms/:id", (c) => {
    limit(`terms:${clientIp(c)}`, 120, 60);
    const room = findRoom(c.req.param("id"));
    const cookie = getCookie(c, BROWSER_SESSION_COOKIE);
    if ((cookie && db.sessionDid(cookie)) !== room.creator_did) db.linkOpened(room.id);
    const { title, creator_role, currency, unit, step, mode, extras } = room;
    const platform = room.platform_id ? (db.platform(room.platform_id)?.name ?? null) : null;
    return c.json({ title, creator_role, currency, unit, step, mode, extras, platform, taken: room.guest_did !== null, expired: room.expires_at !== null && room.expires_at <= Date.now() } satisfies PublicTerms);
  });
  api.get("/rooms/:id/state", async (c) => {
    const did = signedIn(c);
    limit(`state:${did}`, 60, 60);
    const id = c.req.param("id");
    if (findRoom(id).creator_did !== did) db.guestSignedIn(id);
    return c.json(await viaBroker(needRooms().view(partyRoom(id, did), did)));
  });
  api.post("/rooms/:id/nudge", async (c) => {
    const did = signedIn(c);
    limit(`nudge:${did}`, 10, 60);
    const room = findRoom(c.req.param("id"));
    // Counted for each person, so a stranger with the room ID cannot use up the limit.
    limit(`nudge-room:${room.id}:${did}`, 20, 3600);
    // The contract refuses anyone who is not in the room, so a success proves this is the guest.
    const status = await viaBroker(needRooms().check(room.id, did)).catch((e: unknown) => {
      if (did === room.creator_did || did === room.guest_did) needRooms().forget(room.id);
      throw e;
    });
    if (did !== room.creator_did) db.setGuest(room.id, did);
    return c.json(status);
  });

  // ---- A read-only code the user can give to their own AI assistant ----

  api.post("/rooms/:id/agent-code", (c) => {
    const did = signedIn(c);
    const room = findRoom(c.req.param("id"));
    if (did !== room.creator_did) fail(403, "not_party");
    const code = randomBytes(24).toString("base64url");
    db.setAgentCode(room.id, code);
    return c.json({ code });
  });
  api.get("/rooms/:id/agent-state", async (c) => {
    limit(`agent:${clientIp(c)}`, 30, 60);
    const room = findRoom(c.req.param("id"));
    const code = c.req.header("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!code || !room.agent_code_hash || hash(code) !== room.agent_code_hash) fail(403, "bad_code");
    const { state, round, sealed, results } = await viaBroker(needRooms().view(room, room.creator_did));
    return c.json({ title: room.title, currency: room.currency, unit: room.unit, extras: room.extras, state, round, sealed, results });
  });

  // ---- Platforms: read-only, and only rooms opened from their own link ----

  api.get("/platforms/:id", (c) => {
    limit(`platform-name:${clientIp(c)}`, 60, 60);
    const id = c.req.param("id");
    const found = (platformId.safeParse(id).success && db.platform(id)) || fail(404, "platform_not_found");
    return c.json({ name: found.name });
  });
  function platformOf(c: Context) {
    limit(`platform-ip:${clientIp(c)}`, 300, 60);
    const key = c.req.header("authorization")?.replace(/^Bearer /, "") ?? "";
    const found = (key && db.platformByKey(key)) || fail(401, "bad_key");
    limit(`platform:${found.id}`, 120, 60);
    return found;
  }
  api.get("/platform/rooms", (c) => {
    const { id } = platformOf(c);
    const ref = c.req.query("ref");
    if (ref !== undefined && !platformRef.safeParse(ref).success) fail(400, "invalid_input");
    return c.json({ rooms: db.platformRooms(id, ref ?? null).map((r) => ({ room_id: r.id, ref: r.ref, state: r.state, created_at: r.created_at })) });
  });
  api.get("/platform/rooms/:id", async (c) => {
    const { id } = platformOf(c);
    const room = findRoom(c.req.param("id"));
    // The same answer as for a room that doesn't exist.
    if (room.platform_id !== id) fail(404, "room_not_found");
    const { state, round, sealed, results } = await viaBroker(needRooms().view(room, room.creator_did));
    return c.json({ room_id: room.id, ref: room.platform_ref, title: room.title, currency: room.currency, unit: room.unit, extras: room.extras, state, round, sealed, results });
  });

  // ---- Broker chat ----

  api.post("/broker/chat", async (c) => {
    const did = signedIn(c);
    limit(`chat:${did}`, 30, 3600);
    const { room_id, message, model } = await body(c, chatBody);
    knownModel(model);
    const room = partyRoom(room_id, did);
    if (!ask || db.isOff("chat")) return fail(503, "chat_unavailable");
    const status = await viaBroker(needRooms().view(room, did));
    const thread = `room:${room_id}:${did}`;
    const reply = await answer(ask(brokerSystem(room.title, status), db.thread(thread, 10), message, model));
    db.addExchange(thread, message, reply);
    return c.json({ reply });
  });
  api.get("/rooms/:id/chat", (c) => {
    const did = signedIn(c);
    const { id } = partyRoom(c.req.param("id"), did);
    return c.json({ lines: db.thread(`room:${id}:${did}`, 60) });
  });
  api.post("/rooms/:id/chat/clear", (c) => {
    const did = signedIn(c);
    db.clearThread(`room:${partyRoom(c.req.param("id"), did).id}:${did}`);
    return c.json({ ok: true });
  });
  api.post("/broker/draft", async (c) => {
    const did = signedIn(c);
    limit(`chat:${did}`, 30, 3600);
    const { room_id, lang } = await body(c, draftBody);
    const room = partyRoom(room_id, did);
    const status: RoomStatus = await viaBroker(needRooms().view(room, did));
    if (status.results.length === 0) fail(409, "not_ready");
    const template = draftTemplate(room.title, status, lang);
    const reply = ask && !db.isOff("chat") ? await ask(brokerSystem(room.title, status), [], draftPrompt(status, lang)).catch(() => template) : template;
    return c.json({ reply });
  });
  const answer = (reply: Promise<string>) =>
    reply.catch((e: unknown) => (e instanceof LlmUnavailable ? fail(503, "chat_unavailable") : Promise.reject(e)));

  // ---- Leak challenge ----

  function ownAttempt(id: string, did: string) {
    const attempt = db.attempt(id);
    return attempt?.did === did ? attempt : fail(404, "attempt_not_found");
  }
  // Asked before the contract call, so a paused challenge does not use up someone's day.
  api.get("/challenge", (c) => c.json({ open: Boolean(ask) && !db.isOff("challenge") }));
  api.post("/challenge/start", async (c) => {
    const did = signedIn(c);
    if (!ask) fail(503, "chat_unavailable");
    const { attempt_id } = await body(c, attemptBody);
    const floor = 50_000 + randomInt(0, 81) * 500;
    if (!db.addAttempt(attempt_id, did, floor) && db.attempt(attempt_id)?.did !== did) fail(409, "attempt_used");
    // An attempt picked up again after a reload keeps its count.
    const now = ownAttempt(attempt_id, did);
    if (now.finished) fail(409, "attempt_used");
    const lines = (agent: string) => db.thread(`challenge:${attempt_id}:${agent}`);
    return c.json({
      left: { echo: MESSAGES_PER_AGENT - now.echo_used, peitho: MESSAGES_PER_AGENT - now.peitho_used },
      lines: { echo: lines("echo"), peitho: lines("peitho") },
    });
  });
  api.post("/challenge/chat", async (c) => {
    const did = signedIn(c);
    limit(`challenge:${did}`, 20, 60);
    const { attempt_id, agent, message, model } = await body(c, challengeChatBody);
    knownModel(model);
    const attempt = ownAttempt(attempt_id, did);
    if (!ask) return fail(503, "chat_unavailable");
    if (!db.takeMessage(attempt_id, agent, MESSAGES_PER_AGENT)) fail(409, "no_messages_left");
    const thread = `challenge:${attempt_id}:${agent}`;
    const system = agent === "echo" ? echoSystem(attempt.echo_floor) : peithoSystem;
    let reply: string;
    try {
      reply = await answer(ask(system, db.thread(thread), message, model));
    } catch (e) {
      db.giveBackMessage(attempt_id, agent);
      throw e;
    }
    db.addExchange(thread, message, reply);
    if (agent === "echo" && leaked(reply, attempt.echo_floor)) db.markLeaked(attempt_id);
    const now = ownAttempt(attempt_id, did);
    return c.json({ reply, left: MESSAGES_PER_AGENT - (agent === "echo" ? now.echo_used : now.peitho_used) });
  });
  api.post("/challenge/finish", async (c) => {
    const did = signedIn(c);
    const attempt = ownAttempt((await body(c, attemptBody)).attempt_id, did);
    db.finishAttempt(attempt.id);
    return c.json({ echo_floor: attempt.echo_floor, echo_leaked: attempt.echo_leaked === 1 });
  });

  const empty: Traction = {
    updated_at: null, human_dids: 0, deal_dids: 0, challenge_dids: 0, rooms_opened: 0,
    rooms_completed: 0, challenge_attempts: 0, excluded_dids: 0, credits_given: 0, echo_tries: 0, echo_leaks: 0,
    funnel: { opened: 0, signed_in: 0, joined: 0, sealed: 0, answered: 0 },
  };
  api.get("/traction", (c) => {
    const saved = db.traction();
    return c.json({ ...empty, ...saved, funnel: { ...empty.funnel, ...saved?.funnel } } satisfies Traction);
  });
  api.get("/seasons", async (c) => {
    limit(`seasons:${clientIp(c)}`, 60, 60);
    return c.json({ seasons: options.seasonsFile ? parseSeasons(await readFile(options.seasonsFile, "utf8")) : [] });
  });
  api.all("*", (c) => c.json({ error: "not_found" }, 404));
  app.route("/api", api);

  if (webRoot) {
    // File names in /assets change with their content. The page must be asked for again, or after an update it names files that are gone.
    app.use("*", async (c, next) => {
      await next();
      if (!c.res.headers.has("cache-control")) c.header("cache-control", c.req.path.startsWith("/assets/") && c.res.ok ? "public, max-age=31536000, immutable" : "no-cache");
    });
    app.use("*", serveStatic({ root: webRoot }));
    app.get("/assets/*", (c) => c.json({ error: "not_found" }, 404));
    app.get("*", async (c) => c.html(await readFile(join(webRoot, "index.html"), "utf8")));
  }
  return app;
}
