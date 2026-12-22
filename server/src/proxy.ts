import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { didPattern } from "@peitho/shared";

/**
 * Same-origin pass-through to one fixed T3N node. The node sends no
 * Access-Control-Allow-Origin, so browsers cannot call it directly.
 *
 * This file must never log, store or cache a body, cookie or header value.
 */
export const UPSTREAM = "https://cn-api.sg.testnet.t3n.terminal3.io";

/** Every method and path SDK 5.49.0 used during sign-in and a contract call. */
const ALLOWED = new Set([
  "GET /status",
  "GET /api/trust-manifest",
  "GET /api/contracts/current",
  "POST /api/rpc",
]);

const REQUEST_HEADERS = ["accept", "content-type", "session-id"];
const RESPONSE_HEADERS = ["content-type", "session-id", "x-request-id", "retry-after"];

/** Upstream cookies are renamed so our own cookies are never sent upstream. */
const COOKIE_PREFIX = "t3n_";
const MAX_BODY_BYTES = 1024 * 1024;
const TIMEOUT_MS = 30_000;

export type FetchImpl = (url: string, init: RequestInit) => Promise<Response>;

export function toUpstreamCookies(header: string | undefined): string {
  return (header ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(COOKIE_PREFIX))
    .map((part) => part.slice(COOKIE_PREFIX.length))
    .join("; ");
}

/**
 * T3N sets this cookie once a sign-in succeeds, and it names the DID. We take it
 * from the node's own response, so the browser cannot claim someone else's DID.
 */
const SESSION_COOKIE = "t3_session";
export const BROWSER_SESSION_COOKIE = COOKIE_PREFIX + SESSION_COOKIE;
const MAX_SESSION_MS = 24 * 60 * 60 * 1000;

export type OnSession = (cookie: string, did: string, expiresAt: number) => void;

export function readSession(setCookie: string): { cookie: string; did: string; expiresAt: number } | null {
  const pair = setCookie.split(";")[0] ?? "";
  if (!pair.startsWith(`${SESSION_COOKIE}=`)) return null;
  const cookie = pair.slice(SESSION_COOKIE.length + 1);
  for (const part of cookie.split(".")) {
    try {
      const claims = JSON.parse(Buffer.from(part, "base64url").toString()) as { did?: unknown; exp?: unknown };
      if (typeof claims.did !== "string" || !didPattern.test(claims.did)) continue;
      const latest = Date.now() + MAX_SESSION_MS;
      const expiresAt = typeof claims.exp === "number" ? Math.min(claims.exp * 1000, latest) : latest;
      return { cookie, did: claims.did, expiresAt };
    } catch {
      // Not the claims part.
    }
  }
  return null;
}

export function toBrowserCookie(setCookie: string, secure: boolean): string {
  const [pair = "", ...attributes] = setCookie.split(";").map((part) => part.trim());
  // Our own API reads the session cookie too, so that one is sent to the whole site.
  const path = pair.startsWith(`${SESSION_COOKIE}=`) ? "/" : "/t3n";
  const kept = attributes.filter((a) => /^(max-age|expires)=/i.test(a));
  return [
    COOKIE_PREFIX + pair,
    ...kept,
    `Path=${path}`,
    "HttpOnly",
    "SameSite=Strict",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function createProxy(fetchImpl: FetchImpl = fetch, onSession?: OnSession) {
  const proxy = new Hono();

  proxy.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: "body_too_large" }, 413),
    }),
  );

  proxy.all("*", async (c) => {
    const url = new URL(c.req.url);
    const path = url.pathname.replace(/^\/t3n/, "");
    if (!ALLOWED.has(`${c.req.method} ${path}`)) return c.json({ error: "not_allowed" }, 404);

    const headers = new Headers();
    for (const name of REQUEST_HEADERS) {
      const value = c.req.header(name);
      if (value) headers.set(name, value);
    }
    const cookies = toUpstreamCookies(c.req.header("cookie"));
    if (cookies) headers.set("cookie", cookies);

    let upstream: Response;
    let body: ArrayBuffer;
    try {
      upstream = await fetchImpl(UPSTREAM + path + url.search, {
        method: c.req.method,
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        ...(c.req.method === "POST" ? { body: await c.req.arrayBuffer() } : {}),
      });
      body = await upstream.arrayBuffer();
    } catch {
      // The cause is dropped on purpose: it can carry request details.
      return c.json({ error: "upstream_unavailable" }, 502);
    }
    if (upstream.status >= 300 && upstream.status < 400) {
      return c.json({ error: "upstream_redirect" }, 502);
    }

    const out = new Headers({ "cache-control": "no-store" });
    for (const name of RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) out.set(name, value);
    }
    const secure = url.protocol === "https:" || c.req.header("x-forwarded-proto") === "https";
    for (const cookie of upstream.headers.getSetCookie()) {
      out.append("set-cookie", toBrowserCookie(cookie, secure));
      const session = readSession(cookie);
      if (session) onSession?.(session.cookie, session.did, session.expiresAt);
    }
    const noBody = upstream.status === 204;
    return new Response(noBody ? null : body, { status: upstream.status, headers: out });
  });

  return proxy;
}
