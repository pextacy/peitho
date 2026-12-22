/** Adds a signed-in tester to our organisation and gives them credits.
 *   npm run t3:fund -- did:t3n:... [credits] */
import { toBaseUnits } from "@terminal3/t3n-sdk";
import { connectWithKey, measure, required } from "./lib.ts";

const [userDid = "", credits = "600"] = process.argv.slice(2);
if (!/^did:t3n:[0-9a-f]{40}$/.test(userDid)) throw new Error("Usage: npm run t3:fund -- did:t3n:<40 hex> [credits]");
const amount = Number(credits);
if (!(amount > 0 && amount <= 2000)) throw new Error("Credits must be more than 0 and at most 2000");

const { client } = await connectWithKey(required("T3N_API_KEY"));
const orgDid = required("ORG_DID");
console.log("| Step | Result | ms | Admin cost (base units) |\n|---|---|---|---|");
await measure("join organisation", client, () => client.addOrganisationMember(orgDid, userDid).then(() => true));
const funded = await measure(`fund ${amount} credits`, client, () =>
  client.fundAgent(userDid, toBaseUnits(amount), { note: "tester credit" }),
);
process.exit(funded ? 0 : 1);
