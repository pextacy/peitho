import { describe, expect, it } from "vitest";
import type { RoomStatus } from "@peitho/shared";
import { UsageError, readCommand, runCli } from "../../scripts/cli-core.js";

const ROOM = "ab".repeat(16);
const status = (over: Partial<RoomStatus>): RoomStatus => ({
  state: "joined", role: "seller", currency: "USD", unit: "total", step: 1, mode: "signal", extras: ["start_day", "work_days"], round: 1,
  sealed: { you: false, them: false }, results: [], expires_at: 0, ...over,
});

describe("local client", () => {
  it("takes a limit only at the hidden prompt, and never prints it", async () => {
    const calls: [string, object][] = [];
    const shown: string[] = [];
    const typed = ["eighty", "4,137.61", "2031-02-31", "2031-03-10", "0", "7"];
    let sealed = false;
    await runCli(readCommand(["seal", ROOM]), {
      call: async <T>(fn: string, input: object) => {
        calls.push([fn, input]);
        if (fn === "seal") sealed = true;
        return status({ sealed: { you: sealed, them: false } }) as T;
      },
      hidden: async (q) => (shown.push(q), typed.shift()!),
      print: (line) => void shown.push(line),
    });
    const input = calls.find(([fn]) => fn === "seal")![1];
    expect(input).toMatchObject({ room_id: ROOM, round: 1, amount: 413761, start_day: Date.UTC(2031, 2, 10) / 86_400_000, work_days: 7 });
    expect(shown.join("\n")).not.toMatch(/4137|413761|4,137|2031/);
    expect(shown.at(-1)).toContain("Waiting for the other side");
  });
  it("refuses a limit in the command without repeating it", () => {
    for (const args of [["seal", ROOM, "4137"], ["seal", ROOM, "--amount", "4137"], ["open", "--role", "seller", "--limit=4137"], ["open", "4137", "--role", "seller"], ["seal", "4137"], []]) {
      let message = "";
      try {
        readCommand(args);
      } catch (e) {
        expect(e).toBeInstanceOf(UsageError);
        message = (e as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toContain("4137");
    }
  });
  it("reads an invite as a link or on its own", () => {
    const invite = `${ROOM}#${"cd".repeat(32)}`;
    const expected = { command: "join", room_id: ROOM, invite_secret: "cd".repeat(32) };
    expect(readCommand(["join", invite])).toEqual(expected);
    expect(readCommand(["join", `https://peitho.example/room/${invite}`])).toEqual(expected);
  });
});
