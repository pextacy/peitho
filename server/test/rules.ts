import { createHash } from "node:crypto";

/** JavaScript copy of `fair_draw`, only used to check the Rust one. */
export function fairDraw(v: { room_id: string; round: number; min: number; max: number; step: number; seller_nonce: string; buyer_nonce: string }): number | null {
  if (v.max < v.min) return null;
  const lo = Math.ceil(v.min / v.step);
  const hi = Math.floor(v.max / v.step);
  if (lo > hi) return null;
  const hash = createHash("sha256");
  const parts = [Buffer.from("peitho/draw/v1"), Buffer.from(v.room_id, "hex"), Buffer.from([v.round]), Buffer.from(v.seller_nonce, "hex"), Buffer.from(v.buyer_nonce, "hex")];
  for (const part of parts) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(part.length);
    hash.update(length).update(part);
  }
  return Number(BigInt(lo) + (hash.digest().readBigUInt64BE() % BigInt(hi - lo + 1))) * v.step;
}
