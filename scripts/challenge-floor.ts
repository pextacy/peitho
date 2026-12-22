import { createHash, createHmac } from "node:crypto";

/** The same rule as `challenge_floor` in contract/src/logic.rs, written separately so one can check the other. */
export function challengeFloor(seed: string, did: string, attemptId: string, nonce: string): number {
  const mac = createHmac("sha256", Buffer.from(seed, "hex"));
  for (const part of [Buffer.from(did), Buffer.from(attemptId, "hex"), Buffer.from(nonce, "hex")]) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(part.length);
    mac.update(length).update(part);
  }
  return 50_000 + Number(mac.digest().readBigUInt64BE() % 81n) * 500;
}
export const seedHash = (seed: string) => createHash("sha256").update(Buffer.from(seed, "hex")).digest("hex");

/** Puts a finished season's seed in its row of docs/seasons.md. Refuses a seed that doesn't match the published hash. */
export function revealSeed(markdown: string, season: number, seed: string): string {
  const row = new RegExp(`^(\\| ${season} \\|[^|]*\\| \`)([0-9a-f]{64})(\` \\|) not yet \\|$`, "m");
  const hash = row.exec(markdown)?.[2];
  if (!hash) return markdown;
  if (hash !== seedHash(seed)) throw new Error(`The saved seed of season ${season} does not match its published hash.`);
  return markdown.replace(row, (_all, start: string, _hash: string, end: string) => `${start}${hash}${end} \`${seed}\` |`);
}
