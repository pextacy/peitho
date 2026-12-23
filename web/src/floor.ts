/** The contract's floor rule (doc/DOCS.md, "Challenge floor"), run in the browser so nobody has to trust our server. */
const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));

export async function challengeFloor(seed: string, did: string, attemptId: string, nonce: string): Promise<number> {
  const parts = [new TextEncoder().encode(did), bytes(attemptId), bytes(nonce)];
  const message = new Uint8Array(parts.reduce((n, p) => n + 4 + p.length, 0));
  let at = 0;
  for (const part of parts) {
    new DataView(message.buffer).setUint32(at, part.length);
    message.set(part, at + 4);
    at += 4 + part.length;
  }
  const key = await crypto.subtle.importKey("raw", bytes(seed), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, message);
  return 50_000 + Number(new DataView(mac).getBigUint64(0) % 81n) * 500;
}

export async function seedHash(seed: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes(seed));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
