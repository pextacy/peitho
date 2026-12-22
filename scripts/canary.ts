/**
 * Sends a unique value through our proxy inside a real testnet session and
 * checks that nothing the proxy or server handled contains it.
 * Uses the saved test DID. The call targets a contract that does not exist, so it costs nothing.
 */
import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import { createApp } from "../server/src/app.ts";
import { openDb } from "../server/src/db.ts";
import { connectWithKey, errorText, required } from "./lib.ts";

const seen: string[] = [];
const sessionCookies: string[] = [];
const plainErrors: string[] = [];
const keep = (data: string | ArrayBuffer | Uint8Array) =>
  seen.push(typeof data === "string" ? data : Buffer.from(data as ArrayBuffer).toString("latin1"));

/** Plain, hex, UTF-16 and all three base64 alignments. */
export function encodings(value: string): string[] {
  const bytes = Buffer.from(value);
  const base64 = [0, 1, 2].map((pad) =>
    Buffer.concat([Buffer.alloc(pad), bytes]).toString("base64").slice(pad ? 4 : 0).replace(/=+$/, "").slice(0, -1),
  );
  const url = base64.map((s) => s.replaceAll("+", "-").replaceAll("/", "_"));
  return [value, bytes.toString("hex"), Buffer.from(value, "utf16le").toString("latin1"), ...base64, ...url, [...bytes].join(",")];
}
const found = (value: string) => {
  const text = seen.join("\n").toLowerCase();
  return encodings(value).some((e) => text.includes(e.toLowerCase()));
};

for (const method of ["log", "info", "warn", "error"] as const) {
  const original = console[method];
  console[method] = (...args: unknown[]) => (keep(args.map(String).join(" ")), original(...args));
}

const app = createApp({
  db: openDb(":memory:"),
  brokerDid: "",
  contract: "",
  fetchImpl: async (url, init) => {
    keep(url);
    for (const [name, value] of new Headers(init.headers)) {
      if (name !== "cookie") keep(`${name}: ${value}`);
      else for (const c of value.split("; ")) (c.startsWith("t3_session=") ? sessionCookies : seen).push(c);
    }
    if (init.body) keep(init.body as ArrayBuffer);
    const res = await fetch(url, init);
    for (const [name, value] of res.headers) {
      // Known and expected: T3N's session cookie names the DID that signed in.
      if (name === "set-cookie" && value.startsWith("t3_session=")) sessionCookies.push(value);
      else keep(`${name}: ${value}`);
    }
    const body = await res.clone().arrayBuffer();
    keep(body);
    if (!res.ok) plainErrors.push(Buffer.from(body).toString());
    return res;
  },
});
const server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" });
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/t3n`;

const canary = `canary${randomBytes(16).toString("hex")}`;
const { client, address, did } = await connectWithKey(required("T3N_TEST_KEY"), baseUrl);
const before = seen.length;
let reply = "";
try {
  await client.execute({
    contract_id: `z:${"0".repeat(40)}:canary`,
    contract_version: "0.1.0",
    function_name: "seal",
    input: { amount: canary },
  });
} catch (e) {
  reply = errorText(e);
}

const results: [string, boolean][] = [
  ["the call reached the node through the proxy", seen.length > before && /not registered/.test(reply)],
  ["the sealed value is absent from proxy traffic and logs", !found(canary)],
  ["the sign-in address is absent, so sign-in is encrypted too", !found(address)],
  ["the DID is absent outside the T3N session cookie", !found(did)],
  ["the sealed value is absent from session cookies", !sessionCookies.some((c) => c.includes(canary))],
];
// Control: the search must be able to find a value that does leak.
keep(Buffer.from(JSON.stringify({ x: canary })).toString("base64"));
results.push(["control: a base64 leak is detected", found(canary)]);

server.close();
// Contract errors reach the proxy unencrypted, so they must never carry a limit.
process.stdout.write(`INFO error text readable by the proxy: ${plainErrors.some((e) => e.includes("not registered"))}\n`);
for (const [name, ok] of results) process.stdout.write(`${ok ? "PASS" : "FAIL"} ${name}\n`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
