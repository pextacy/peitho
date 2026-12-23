/**
 * Two accounts of our own finish a room on testnet, then the refusals are checked.
 * The seller is the organisation admin; the buyer is an agent acting for itself, because a
 * test key without a verified email cannot hold credits. Costs about 2,300 credits, of which
 * 1,800 move to our two agents. Every DID must be in docs/excluded-dids.md, or it stops.
 *   npm run t3:smoke -- --fund          move the credits first
 *   npm run t3:smoke -- --agent-only    only check that the agent cannot seal or withdraw; free
 */
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fanOutGrant, getContractVersion, getNodeUrl, invoke, toBaseUnits, type BoundGrant } from "@terminal3/t3n-sdk";
import { BROKER_FUNCTIONS, errorCode, type RoomStatus, type RoundResult } from "@peitho/shared";
import { parseExcluded } from "../server/src/traction.ts";
import { available, connectWithKey, errorText, measure, required, saveEnv } from "./lib.ts";

const contract = required("PUBLIC_CONTRACT");
const orgDid = required("ORG_DID");
const brokerDid = required("BROKER_DID");
const brokerKey = required("BROKER_API_KEY");
const { client, did } = await connectWithKey(required("T3N_API_KEY"));
if (!process.env.TEST_PARTY_KEY) {
  const party = await client.createAgent(orgDid, "Peitho test party");
  saveEnv("TEST_PARTY_KEY", party.apiKey);
  saveEnv("TEST_PARTY_DID", party.agentDid.value);
}
const buyerKey = required("TEST_PARTY_KEY");
const buyerDid = required("TEST_PARTY_DID");

const excluded = parseExcluded(await readFile(new URL("../docs/excluded-dids.md", import.meta.url), "utf8"));
const unlisted = [did, buyerDid, brokerDid].filter((d) => !excluded.has(d));
if (unlisted.length) throw new Error(`Add to docs/excluded-dids.md first: ${unlisted.join(", ")}`);

const contract_version = await getContractVersion(getNodeUrl(), contract);
const seller = <T>(function_name: string, input: object) =>
  client.executeAndDecode<T>({ contract_id: contract, contract_version, function_name, input });
const byKey = <T>(apiKey: string, function_name: string, input: object, pii_did?: string) =>
  invoke({ baseUrl: getNodeUrl(), apiKey, request: { contract_id: contract, contract_version, function_name, input, ...(pii_did ? { pii_did } : {}) } }) as Promise<T>;
const buyer = <T>(function_name: string, input: object) => byKey<T>(buyerKey, function_name, input);
const broker = <T>(function_name: string, input: object) => byKey<T>(brokerKey, function_name, input, did);
const hex = (n: number) => randomBytes(n).toString("hex");
const room_id = hex(16);
const invite_secret = hex(32);
const invite_hash = createHash("sha256").update(Buffer.from(invite_secret, "hex")).digest("hex");

let failed = false;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  failed ||= !ok;
};
/** Passes only for the expected reason, so an empty balance cannot look like a refusal. */
const refused = async (name: string, action: Promise<unknown>, ...codes: string[]) => {
  const e = await action.then(() => null, (error: unknown) => error ?? new Error("unknown"));
  const code = errorCode(e);
  check(`${name} (${e === null ? "it was allowed" : (code ?? errorText(e))})`, code !== null && codes.includes(code));
};
/** The node must refuse because neither function is granted. The SDK hides that text, so it is read here. */
const agentCannotWrite = async (room: string) => {
  for (const [name, input] of [["seal", { room_id: room, round: 1, amount: 1, nonce: hex(32) }], ["withdraw", { room_id: room }]] as const) {
    let body = "";
    const allowed = await invoke({
      baseUrl: getNodeUrl(), apiKey: brokerKey,
      request: { contract_id: contract, contract_version, function_name: name, input, pii_did: did },
      fetch: async (...args: Parameters<typeof fetch>) => {
        const res = await fetch(...args);
        body = await res.clone().text();
        return res;
      },
    }).then(() => true, () => false);
    // Without any grant the refusal proves nothing about this function.
    const noGrant = !allowed && body.includes("member_delegation_not_found");
    check(`agent cannot ${name}${noGrant ? " (not tested: the admin has given the broker no permission; allow it first)" : ""}`, !allowed && body.includes("function_not_delegated"));
  }
};
const must = async <T>(name: string, step: () => Promise<T>): Promise<void> => {
  let ok = false;
  await measure(name, client, async () => { await step(); ok = true; });
  if (!ok) {
    console.log(`FAIL ${name}: stopped, so nothing more is spent`);
    process.exit(1);
  }
};

if (process.argv.includes("--agent-only")) {
  await agentCannotWrite(room_id);
  process.exit(failed ? 1 : 0);
}

console.log("| Step | Result | ms | Cost to the admin (base units) |\n|---|---|---|---|");
if (process.argv.includes("--fund")) {
  for (const [name, to] of [["buyer", buyerDid], ["broker", brokerDid]] as const) {
    await must(`fund ${name}, 900 credits`, () => client.fundAgent(to, toBaseUnits(900), { note: "smoke test" }));
  }
}
await must("open-room", () => seller("open-room", { room_id, role: "seller", currency: "USD", unit: "total", step: 500, mode: "fair_draw", invite_hash }));
await must("grant", () => client.updateMemberDelegation(
  fanOutGrant<BoundGrant>(
    { grantee: brokerDid, contract_id: contract, scopes: [], allowed_hosts: [], window: { valid_until_secs: Math.floor(Date.now() / 1000) + 14 * 86_400 } },
    BROKER_FUNCTIONS,
  ),
));
await refused("outsider cannot read the room", buyer("status", { room_id }), "not_party");
await refused("the same person cannot take both seats", seller("join-room", { room_id, invite_secret }), "same_party");
await refused("a wrong invite is refused", buyer("join-room", { room_id, invite_secret: hex(32) }), "bad_invite");
await must("join-room (buyer pays)", () => buyer("join-room", { room_id, invite_secret }));
await agentCannotWrite(room_id);
await must("seal (seller)", () => seller("seal", { room_id, round: 1, amount: 8000, nonce: hex(32) }));
await refused("cannot evaluate with one seal", seller("evaluate", { room_id }), "not_ready");
await must("seal (buyer pays)", () => buyer("seal", { room_id, round: 1, amount: 10000, nonce: hex(32) }));

const results = await Promise.allSettled([broker<RoundResult>("evaluate", { room_id }), buyer<RoundResult>("evaluate", { room_id })]);
for (const r of results) if (r.status === "rejected") console.log(`note: one evaluation was refused (${errorCode(r.reason) ?? errorText(r.reason)})`);
const answers = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
const [answer] = answers;
check("the answer is yes", answer?.overlap === true);
check("the price is inside both limits and on the grid", answer?.price != null && answer.price >= 8000 && answer.price <= 10000 && answer.price % 500 === 0);
const status = await broker<RoomStatus>("status", { room_id }).catch((e: unknown) => (console.log(`note: broker status failed (${errorCode(e) ?? errorText(e)})`), null));
check("the broker reads the answer", status?.results.at(-1)?.overlap === true);
check("everyone gets the same price", answers.length > 0 && answers.every((a) => a.price === status?.results.at(-1)?.price));
check("both seals are gone", status?.state === "settled" && !status.sealed.you && !status.sealed.them);
await refused("cannot seal a finished room", seller("seal", { room_id, round: 1, amount: 1, nonce: hex(32) }), "rounds_exhausted");
console.log(`Admin balance: ${(await available(client)) / 1e6} credits`);
process.exit(failed ? 1 : 0);
