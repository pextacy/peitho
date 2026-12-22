/** Opens a challenge season, publishes the seeds of the ones it ends, and records the seed's hash. Publish the hash before anyone plays.
 *   npm run t3:season -- <number> */
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { getContractVersion, getNodeUrl } from "@terminal3/t3n-sdk";
import { revealSeed, seedHash } from "./challenge-floor.ts";
import { connectWithKey, required, saveEnv } from "./lib.ts";

const season = Number(process.argv[2]);
if (!Number.isInteger(season) || season < 1) throw new Error("Usage: npm run t3:season -- <number>");
const name = `SEASON_${season}_SEED`;
// Saved before use: without the seed, nobody could ever check this season.
if (!process.env[name]) saveEnv(name, randomBytes(32).toString("hex"));
const seed = required(name);
const contract = required("PUBLIC_CONTRACT");
const { client } = await connectWithKey(required("T3N_API_KEY"));
const { seed_hash } = await client.executeAndDecode<{ seed_hash: string }>({
  contract_id: contract,
  contract_version: await getContractVersion(getNodeUrl(), contract),
  function_name: "set-season",
  input: { season, seed },
});
if (seed_hash !== seedHash(seed)) throw new Error("The contract returned a different hash. Do not start this season.");
const file = new URL("../docs/seasons.md", import.meta.url);
let table = `${readFileSync(file, "utf8").trimEnd()}\n| ${season} | ${new Date().toISOString()} | \`${seed_hash}\` | not yet |\n`;
// Saved at once: the season is open whatever happens below.
writeFileSync(file, table);
// The contract takes no more offers for an earlier season, so its seed can be public now.
for (let old = 1; old < season; old++) {
  const oldSeed = process.env[`SEASON_${old}_SEED`];
  if (oldSeed) table = revealSeed(table, old, oldSeed);
}
writeFileSync(file, table);
console.log(`Season ${season} is open. Its hash is in docs/seasons.md; publish it before the first attempt.`);
process.exit(0);
