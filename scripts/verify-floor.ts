/** Recomputes a challenge floor after a season's seed is published. No key or network needed.
 *   npm run verify-floor -- <seed> <did> <attempt> <nonce> */
import { challengeFloor, seedHash } from "./challenge-floor.ts";

const [seed = "", did = "", attempt = "", nonce = ""] = process.argv.slice(2);
if (!/^[0-9a-f]{64}$/.test(seed) || !/^did:t3n:[0-9a-f]{40}$/.test(did) || !/^[0-9a-f]{32}$/.test(attempt) || !/^[0-9a-f]{64}$/.test(nonce)) {
  throw new Error("Usage: npm run verify-floor -- <seed> <did> <attempt> <nonce>");
}
console.log(`Seed hash ${seedHash(seed)} (compare with docs/seasons.md)`);
console.log(`Floor $${challengeFloor(seed, did, attempt, nonce) / 100}`);
