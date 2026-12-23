import { invoke } from "@terminal3/t3n-sdk";
import type { RoomRow } from "./db.js";
import { errorCode, type Role, type RoomStatus, type RoundResult } from "@peitho/shared";
import { UPSTREAM } from "./proxy.js";

/** The only two functions a user grants the agent. There is no `seal` or `withdraw` here on purpose. */
export interface Broker {
  status(roomId: string, partyDid: string): Promise<RoomStatus>;
  evaluate(roomId: string, partyDid: string): Promise<RoundResult>;
}

export function createBroker(config: { apiKey: string; contract: string; version: string }): Broker {
  const call = async <T>(function_name: "status" | "evaluate", room_id: string, pii_did: string) =>
    (await invoke({
      baseUrl: UPSTREAM,
      apiKey: config.apiKey,
      request: { contract_id: config.contract, contract_version: config.version, function_name, pii_did, input: { room_id } },
    })) as T;
  return {
    status: (room, did) => call<RoomStatus>("status", room, did),
    evaluate: (room, did) => call<RoundResult>("evaluate", room, did),
  };
}

const other = (role: Role): Role => (role === "seller" ? "buyer" : "seller");

/**
 * Remembers the last answer for each room, so an open page can poll without
 * spending the agent's credits. Holds no limit: the contract never returns one.
 */
export function createRooms(broker: Broker, onStatus: (roomId: string, status: RoomStatus) => void = () => undefined) {
  /** Without credits the broker stops answering, and nobody would know: pages fall back to the user's own session. */
  let broke = false;
  async function ask<T>(call: Promise<T>): Promise<T> {
    try {
      const answer = await call;
      broke = false;
      return answer;
    } catch (e) {
      const now = errorCode(e) === "insufficient_credit";
      if (now && !broke) console.error("The broker has no credits left. Send it some: npm run t3:setup -- --fund=900");
      broke = now;
      throw e;
    }
  }
  const cache = new Map<string, { status: RoomStatus; order: number }>();
  let reads = 0;
  /** Rooms with an open page: who to act for, when the page last asked, when we last looked. */
  const watched = new Map<string, { did: string; seen: number; checked: number }>();
  const finished = (s: RoomStatus) => s.state === "settled" || s.state === "closed" || s.state === "expired";
  const flip = (s: RoomStatus): RoomStatus => ({
    ...s,
    role: other(s.role),
    sealed: { you: s.sealed.them, them: s.sealed.you },
  });

  async function check(roomId: string, did: string): Promise<RoomStatus> {
    const checked = Date.now();
    const waiting = watched.get(roomId);
    if (waiting) waiting.checked = checked; // Also when the check fails, so it can't hold up other rooms.
    let order = ++reads;
    let status = await ask(broker.status(roomId, did));
    if (status.state === "ready") {
      // Both pages can ask at once. If the other request won, the answer is already there.
      const failed = await ask(broker.evaluate(roomId, did)).then(() => null, (e: unknown) => ({ e }));
      order = ++reads;
      status = await ask(broker.status(roomId, did));
      if (failed && status.state === "ready") throw failed.e;
    }
    const newer = cache.get(roomId);
    // A slow reply must not replace the answer to a later question.
    if (newer && newer.order > order) return newer.status.role === status.role ? newer.status : flip(newer.status);
    if (cache.size > 5000) cache.clear();
    cache.set(roomId, { status, order });
    onStatus(roomId, status);
    if (finished(status)) watched.delete(roomId);
    else watched.set(roomId, { did, seen: watched.get(roomId)?.seen ?? checked, checked });
    return status;
  }

  return {
    check,
    outOfCredit: () => broke,
    /** Something changed that we could not read, so the next view must ask again. */
    forget: (roomId: string) => void cache.delete(roomId),
    async view(room: RoomRow, did: string): Promise<RoomStatus> {
      const role = did === room.creator_did ? room.creator_role : other(room.creator_role);
      let status = cache.get(room.id)?.status;
      // A saved status does not know that time has passed.
      if (!status || (!finished(status) && status.expires_at * 1000 <= Date.now())) status = await check(room.id, did);
      const watch = watched.get(room.id);
      if (watch) watch.seen = Date.now();
      return status.role === role ? status : flip(status);
    },
    /**
     * Looks again at rooms where someone is waiting on an open page and at least one side
     * has sealed, in case the page that sealed last closed before it could ask.
     */
    async watch(everyMs: number, limit = 20): Promise<void> {
      const now = Date.now();
      for (const [id, w] of watched) if (now - w.seen > 10 * 60_000) watched.delete(id);
      const due = [...watched]
        .filter(([id, w]) => {
          const s = cache.get(id)?.status;
          // A little under one interval, or timer jitter would skip every second look.
          return (!s || s.sealed.you || s.sealed.them) && now - w.seen < 60_000 && now - w.checked >= everyMs * 0.9;
        })
        .sort(([, a], [, b]) => a.checked - b.checked)
        .slice(0, limit);
      await Promise.allSettled(due.map(([id, w]) => check(id, w.did)));
    },
  };
}
