/**
 * The local client from doc/DOCS.md section 9, without its connection, so tests can run it.
 * A limit is only ever typed at a hidden prompt: it is never an argument, printed or saved.
 */
import { createHash, randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { MODES, ROLES, UNITS, currencies, formatMoney, parseMinor, type RoomStatus } from "@peitho/shared";

export interface CliDeps {
  /** Calls the contract as the signed-in person. */
  call: <T>(fn: string, input: object) => Promise<T>;
  /** Asks for a line without showing it. */
  hidden: (question: string) => Promise<string>;
  print: (line: string) => void;
}
export const USAGE = `Usage:
  npm run cli -- open --role seller|buyer [--currency USD] [--unit total] [--mode signal|fair_draw] [--step 50]
  npm run cli -- join <invite>
  npm run cli -- seal <room>
  npm run cli -- answer <room>
  npm run cli -- withdraw <room>
Your limit is asked for at a hidden prompt. Never put it in the command.`;

export class UsageError extends Error {}
const hex = (bytes: number) => randomBytes(bytes).toString("hex");
function pick<T extends string>(all: readonly T[], value: string, name: string): T {
  const found = all.find((v) => v === value);
  if (!found) throw new UsageError(`--${name} must be one of: ${all.join(", ")}`);
  return found;
}
/** Refuses days that don't exist, which Date would move into the next month. */
function dayNumber(text: string): number {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(text) ? ms / 86_400_000 : NaN;
}
const roomArg = (text = "") => {
  if (!/^[0-9a-f]{32}$/.test(text)) throw new UsageError("Give the 32-character room ID.");
  return text;
};

export function readCommand(argv: string[]) {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        role: { type: "string" }, currency: { type: "string", default: "USD" }, unit: { type: "string", default: "total" },
        mode: { type: "string", default: "signal" }, step: { type: "string", default: "50" },
      },
    });
    const [command, target, ...rest] = positionals;
    if (rest.length || !command) throw new UsageError(USAGE);
    if (command === "open") {
      const currency = pick(currencies, values.currency, "currency");
      const mode = pick(MODES, values.mode, "mode");
      const step = mode === "fair_draw" ? parseMinor(values.step, currency) : 1;
      if (step === null || target) throw new UsageError(USAGE);
      return { command, terms: { role: pick(ROLES, values.role ?? "", "role"), currency, unit: pick(UNITS, values.unit, "unit"), mode, step } } as const;
    }
    if (command === "join") {
      const [room, secret = ""] = (target ?? "").replace(/^https?:\/\/[^#]*\/room\//, "").split("#");
      if (!/^[0-9a-f]{64}$/.test(secret)) throw new UsageError("Paste the whole invite, including the part after #.");
      return { command, room_id: roomArg(room), invite_secret: secret } as const;
    }
    if (command === "seal" || command === "answer" || command === "withdraw") return { command, room_id: roomArg(target) } as const;
    throw new UsageError(USAGE);
  } catch (e) {
    // parseArgs quotes what was typed, which could be a limit.
    throw e instanceof UsageError ? e : new UsageError(USAGE);
  }
}

export async function runCli(cmd: ReturnType<typeof readCommand>, { call, hidden, print }: CliDeps): Promise<void> {
  const status = (room_id: string) => call<RoomStatus>("status", { room_id });

  async function sealIn(room_id: string) {
    const s = await status(room_id);
    const per = s.unit === "total" ? "in total" : `per ${s.unit}`;
    const what = s.role === "seller" ? "least you'd accept" : "most you'd pay";
    const extras: Record<string, number> = {};
    let amount: number | null = null;
    while (amount === null) {
      amount = parseMinor(await hidden(`The ${what}, ${per}, in ${s.currency} (hidden): `), s.currency);
      if (amount === null) print("That isn't one clear amount. Try again.");
    }
    for (const extra of s.extras) {
      const date = extra === "start_day";
      const question = date
        ? s.role === "seller" ? "Earliest start, YYYY-MM-DD (hidden): " : "Latest start, YYYY-MM-DD (hidden): "
        : s.role === "seller" ? "Most days of work you'd include (hidden): " : "Fewest days of work you need (hidden): ";
      let value = NaN;
      while (!Number.isInteger(value) || value < 1) {
        const typed = (await hidden(question)).trim();
        value = date ? dayNumber(typed) : /^\d{1,4}$/.test(typed) ? Number(typed) : NaN;
        if (!Number.isInteger(value) || value < 1) print("That isn't valid. Try again.");
      }
      extras[extra] = value;
    }
    await call("seal", { room_id, round: s.round, amount, ...extras, nonce: hex(32) });
    print("Sealed. It stays in the enclave until the answer, or until you withdraw it.");
    await answer(room_id);
  }

  async function answer(room_id: string) {
    let s = await status(room_id);
    if (s.state === "ready") {
      await call("evaluate", { room_id });
      s = await status(room_id);
    }
    const last = s.results.at(-1);
    if (last && !s.sealed.you && !s.sealed.them) {
      print(`Round ${last.round}: your ranges ${last.overlap ? "overlap" : "don't overlap"}.`);
      if (last.price !== null) print(`The price drawn is ${formatMoney(last.price, s.currency)}.`);
      if (s.state === "joined") print(`You can both seal again: npm run cli -- seal ${room_id}`);
    } else if (s.state === "expired") print("This room has expired.");
    else print(s.sealed.you ? `Waiting for the other side. Check later: npm run cli -- answer ${room_id}` : `You haven't sealed yet: npm run cli -- seal ${room_id}`);
  }

  switch (cmd.command) {
    case "open": {
      const [room_id, secret] = [hex(16), hex(32)];
      await call("open-room", { room_id, ...cmd.terms, invite_hash: createHash("sha256").update(Buffer.from(secret, "hex")).digest("hex") });
      print(`Room ${room_id} is open. Send this invite to the other side; it works for one person:\n  ${room_id}#${secret}`);
      return sealIn(room_id);
    }
    case "join":
      await call("join-room", { room_id: cmd.room_id, invite_secret: cmd.invite_secret });
      return sealIn(cmd.room_id);
    case "seal":
      return sealIn(cmd.room_id);
    case "answer":
      return answer(cmd.room_id);
    case "withdraw":
      await call("withdraw", { room_id: cmd.room_id });
      print("Your number is withdrawn.");
  }
}
