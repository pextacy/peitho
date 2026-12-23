/**
 * Finished challenge tries, kept on this device so their floors can be checked once
 * the season's seed is out. The floor is Peitho's, not a person's limit.
 */
export interface Played {
  did: string;
  attempt_id: string;
  nonce: string;
  season: number;
  floor: number;
}
const KEY = "peitho:played";
const KEEP = 20;

export function readPlayed(): Played[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? (saved as Played[]) : [];
  } catch {
    return [];
  }
}
export function keepPlayed({ did, attempt_id, nonce, season, floor }: Played) {
  try {
    const others = readPlayed().filter((p) => p.attempt_id !== attempt_id);
    localStorage.setItem(KEY, JSON.stringify([{ did, attempt_id, nonce, season, floor }, ...others].slice(0, KEEP)));
  } catch {
    // Private mode: the result page still shows the values.
  }
}
