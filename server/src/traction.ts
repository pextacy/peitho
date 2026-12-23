import type { ActivityEntry } from "@terminal3/t3n-sdk";
import type { Funnel, Season, Traction } from "@peitho/shared";

/** Counts what the activity log proves. Definitions are in doc/DOCS.md section 6. */
export function countTraction(entries: ActivityEntry[], contract: string, excluded: Set<string>,
  ours: { credits_given: number; echo_tries: number; echo_leaks: number; funnel: Funnel }, now = Date.now()): Traction {
  const deal = new Set<string>();
  const challenge = new Set<string>();
  const skipped = new Set<string>();
  const seen = new Set<number>();
  let rooms_opened = 0;
  let rooms_completed = 0;
  let challenge_attempts = 0;

  for (const e of entries) {
    if (e.contract !== contract || e.outcome !== "success" || seen.has(e.seq_no)) continue;
    seen.add(e.seq_no);
    if (excluded.has(e.on_behalf_of)) {
      skipped.add(e.on_behalf_of);
      continue;
    }
    const human = e.caller_type === "human";
    if (human && e.function === "open-room") rooms_opened++;
    if (human && e.function === "seal") deal.add(e.actor);
    if (human && e.function === "challenge-start") {
      challenge.add(e.actor);
      challenge_attempts++;
    }
    // The contract labels one evaluation per room, and only two different DIDs can reach it.
    if (e.function === "evaluate" && e.custom?.first === "true") rooms_completed++;
  }
  return {
    updated_at: now,
    human_dids: new Set([...deal, ...challenge]).size,
    deal_dids: deal.size,
    challenge_dids: challenge.size,
    rooms_opened,
    rooms_completed,
    challenge_attempts,
    excluded_dids: skipped.size,
    ...ours,
  };
}

export const parseExcluded = (markdown: string) => new Set(markdown.match(/did:t3n:[0-9a-f]{40}/g) ?? []);

/** Reads the table in docs/seasons.md, newest first. */
export const parseSeasons = (markdown: string): Season[] =>
  [...markdown.matchAll(/^\| (\d+) \| ([^|]+) \| `([0-9a-f]{64})` \| (?:`([0-9a-f]{64})`|not yet) \|$/gm)]
    .map(([, season, opened, hash, seed]) => ({ season: Number(season), opened: opened!, hash: hash!, seed: seed ?? null }))
    .reverse();
