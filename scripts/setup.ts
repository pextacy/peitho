/**
 * Creates the organisation and broker agent. Reruns reuse what .env records.
 *   npm run t3:setup                 organisation and agent
 *   npm run t3:setup -- --fund=900   also move 900 credits to the agent (one deal uses about 700)
 *   npm run t3:setup -- --register   also register the contract and its maps (about 1,900 credits)
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { TenantClient, formatTokens, getNodeUrl, toBaseUnits } from "@terminal3/t3n-sdk";
import { available, connectWithKey, errorText, measure, required, saveEnv } from "./lib.ts";

const flags = new Set(process.argv.slice(2));
const { client, did: tenantDid } = await connectWithKey(required("T3N_API_KEY"));
const tenant = new TenantClient({ t3n: client, baseUrl: getNodeUrl(), tenantDid });
await tenant.tenant.me();
console.log(`Tenant ${tenantDid}, balance ${formatTokens(await available(client))} credits`);

if (!process.env.ORG_DID) {
  const existing = (await client.myOrgs()).map((d) => d.value);
  if (existing.length > 1) {
    throw new Error(`This account is in ${existing.length} organisations. Put the right one in ORG_DID: ${existing.join(", ")}`);
  }
  saveEnv("ORG_DID", existing[0] ?? (await client.createOrganisation("Peitho")).value);
}
const orgDid = required("ORG_DID");
console.log(`Organisation ${orgDid}`);

if (!process.env.BROKER_DID) {
  const agent = await client.createAgent(orgDid, "Peitho Broker");
  saveEnv("BROKER_API_KEY", agent.apiKey);
  saveEnv("BROKER_DID", agent.agentDid.value);
  console.log("Agent key saved to .env. It cannot be shown again: copy it to a password manager.");
}
const brokerDid = required("BROKER_DID");
console.log(`Broker agent ${brokerDid}`);

const fund = [...flags].find((f) => f.startsWith("--fund"));
if (fund) {
  const credits = Number(fund.split("=")[1]);
  if (!Number.isInteger(credits) || credits < 1 || credits > 5000) throw new Error("Use --fund=<credits>, 1 to 5000");
  await client.fundAgent(brokerDid, toBaseUnits(credits), { note: "initial credit" });
  console.log(`Moved ${credits} credits to the broker agent`);
}

if (flags.has("--register")) {
  const tail = "peitho";
  const version = process.env.CONTRACT_VERSION || "0.1.0";
  const wasm = await readFile(new URL("../contract/target/wasm32-wasip2/release/peitho.wasm", import.meta.url));
  const wasmHash = createHash("sha256").update(wasm).digest("hex");
  if (process.env.REGISTERED_VERSION !== version) {
    console.log("| Step | Result | ms | Cost (base units) |\n|---|---|---|---|");
    const result = await measure(`register ${tail} ${version}`, client, () => tenant.contracts.register({ tail, version, wasm }));
    if (!result) throw new Error("Registration failed. Nothing else was changed.");
    // The id is shown only once, so it is saved first.
    saveEnv("CONTRACT_ID", String(result.contract_id));
    saveEnv("REGISTERED_VERSION", version);
    saveEnv("PUBLIC_CONTRACT", `z:${tenantDid.slice("did:t3n:".length)}:${tail}`);
  }
  // A new version has a new id, so every map must be moved to it.
  const only = { only: [Number(required("CONTRACT_ID"))] };
  for (const map of ["rooms", "seals", "challenge"]) {
    try {
      await tenant.maps.create({ tail: map, visibility: "private", readers: only, writers: only });
    } catch (e) {
      if (!/already.?exists/i.test(errorText(e))) throw e;
      await tenant.maps.update(map, { readers: only, writers: only });
    }
  }
  console.log(`Contract ${process.env.PUBLIC_CONTRACT}, version ${version}, id ${process.env.CONTRACT_ID}, WASM sha256 ${wasmHash}`);
}
process.exit(0);
