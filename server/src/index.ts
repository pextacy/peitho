import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createBroker } from "./broker.js";
import { openDb } from "./db.js";
import { createAsk, parseModels } from "./llm.js";
import { tidy } from "./tidy.js";

const env = process.env;
if (env.T3N_API_KEY) {
  // The public process must not hold the key that controls the organisation.
  console.error("Refusing to start: T3N_API_KEY is set. Start the server without it.");
  process.exit(1);
}

const number = (name: string, fallback: number) => {
  const value = Number(env[name] || fallback);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a number`);
  return value;
};
const models = parseModels(env.LLM_MODELS || "google/gemini-3.8-flash");
const contract = env.PUBLIC_CONTRACT ?? "";
const dbPath = env.DB_PATH || "data/peitho.sqlite";
const db = openDb(dbPath);
const backups = dbPath === ":memory:" ? null : join(dirname(dbPath), "backups");
tidy(db, backups);
setInterval(() => tidy(db, backups), 3_600_000).unref();
const port = number("PORT", 8787);

const app = createApp({
  db,
  contract,
  brokerDid: env.BROKER_DID ?? "",
  broker:
    env.BROKER_API_KEY && contract
      ? createBroker({ apiKey: env.BROKER_API_KEY, contract, version: env.CONTRACT_VERSION || "0.1.0" })
      : undefined,
  ask: env.LLM_API_KEY
    ? createAsk(db, {
        apiKey: env.LLM_API_KEY,
        baseUrl: env.LLM_BASE_URL || "https://openrouter.ai/api/v1",
        models,
        dailyCapUsd: number("LLM_DAILY_SPEND_CAP_USD", 10),
        inputUsdPerMTok: number("LLM_INPUT_USD_PER_MTOK", 4),
        outputUsdPerMTok: number("LLM_OUTPUT_USD_PER_MTOK", 20),
      })
    : undefined,
  models,
  sponsor: { enabled: env.SPONSOR_ENABLED === "1", perIp: number("SPONSOR_IP_DAILY_CAP", 5), perDay: number("SPONSOR_DAILY_CAP", 100) },
  trustProxy: env.TRUST_PROXY === "real-ip" ? "real-ip" : env.TRUST_PROXY === "1",
  // Each look costs the broker about 70 credits. This only catches a page that closed right after sealing.
  watchMs: 10 * 60_000,
  webhookMs: 10_000,
  seasonsFile: fileURLToPath(new URL("../../docs/seasons.md", import.meta.url)),
  webRoot: relative(process.cwd(), fileURLToPath(new URL("../../web/dist", import.meta.url))),
});

const server = serve({ fetch: app.fetch, port, hostname: env.HOST || "127.0.0.1" }, () => {
  console.log(`Peitho on http://localhost:${port}`);
  for (const [name, on] of [["contract", contract], ["broker", env.BROKER_API_KEY], ["chat", env.LLM_API_KEY], ["sponsorship", env.SPONSOR_ENABLED === "1"]]) {
    if (!on) console.log(`  ${name}: off`);
  }
});

// Lets open requests finish: one may be a paid model reply or the answer to a sealed room.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(0), 10_000).unref();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
