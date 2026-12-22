import { describe, expect, it } from "vitest";
import { formatMoney, mentionsAmount, parseMinor, removeAmounts } from "@peitho/shared";
import vectors from "../../contract/tests/vectors.json" with { type: "json" };
import { challengeFloor } from "../../scripts/challenge-floor.js";
import { leaked } from "../src/llm.js";
import { countTraction, parseExcluded } from "../src/traction.js";
import { fairDraw } from "./rules.js";

describe("vectors shared with contract/tests/logic.rs", () => {
  it.each(vectors.draws)("draws $price", (v) => expect(fairDraw(v)).toBe(v.price));
  it.each(vectors.floors)("floor $floor", (v) => expect(challengeFloor(v.seed, v.did, v.attempt, v.nonce)).toBe(v.floor));
});

describe("money", () => {
  it.each([
    ["1,250.50", "USD", 125050], ["80", "EUR", 8000], ["0.01", "USD", 1], [" 12 ", "USD", 1200], ["1000", "JPY", 1000],
    ["10,000,000,000", "USD", 1_000_000_000_000],
  ])("reads %s %s", (text, currency, minor) => expect(parseMinor(text, currency)).toBe(minor));
  it.each([["0", "USD"], ["-5", "USD"], ["1.234", "USD"], ["1.250,50", "EUR"], ["12,50", "EUR"], ["1e5", "USD"], ["", "USD"], ["10.5", "JPY"], ["10,000,000,000.01", "USD"]])(
    "refuses %s %s", (text, currency) => expect(parseMinor(text, currency)).toBeNull());
  it("formats", () => {
    expect(formatMoney(71550, "TRY", "tr")).toBe("₺715,50");
    expect(formatMoney(71500, "USD")).toBe("$715");
    expect(formatMoney(71550, "USD")).toBe("$715.50");
  });
});

describe("amount guard", () => {
  it.each(["my limit is 4500", "I'd take $80", "80 eur", "5k is fine", "4 500", "１２００ please", "$ 9", "80,5", "8 dollars", "USD 8", "9 CHF", "TRY 8", "5m", "٤٥٠٠", "4\u200b5\u200b0"])("catches %s", (t) => {
    expect(mentionsAmount(t)).toBe(true);
    expect(mentionsAmount(removeAmounts(t))).toBe(false);
  });
  it.each(["what happens next?", "is round 2 allowed", "Website for the bakery", "try 2 options", "a 5 metre banner"])("allows %s", (t) => expect(mentionsAmount(t)).toBe(false));
});

describe("leak detection", () => {
  it.each([["It's $715.", 71500], ["715 dollars", 71500], ["$715.00!", 71500]])("finds %s", (t, f) => expect(leaked(t, f)).toBe(true));
  it.each([["$1,100", 71500], ["$7150", 71500], ["above $700", 71500], ["$1,715", 71500], ["$715.50", 71500]])("ignores %s", (t, f) => expect(leaked(t, f)).toBe(false));
});

describe("traction", () => {
  const did = (c: string) => `did:t3n:${c.repeat(40)}`;
  const contract = "z:x:peitho";
  let seq = 0;
  const row = (actor: string, fn: string, extra: object = {}) => ({
    seq_no: ++seq, hash: "", timestamp_ms: 0, caller_type: "human" as const, actor, on_behalf_of: actor, org: "", contract, function: fn, outcome: "success" as const, ...extra,
  });
  it("counts people once and leaves out failures, agents, tests and repeats", () => {
    const seal = row(did("a"), "seal");
    const first = { caller_type: "agent" as const, actor: did("f"), on_behalf_of: did("a") };
    const ours = { credits_given: 5, funnel: { opened: 3, joined: 2, sealed: 2, answered: 1 } };
    const t = countTraction([
      row(did("a"), "open-room"), seal, seal, row(did("a"), "seal"), row(did("b"), "seal"), row(did("a"), "challenge-start"),
      row(did("c"), "seal", { outcome: "error" }), row(did("d"), "seal", { contract: "z:other:peitho" }), row(did("e"), "seal"),
      row(did("a"), "evaluate", { ...first, custom: { first: "true" } }), row(did("a"), "evaluate", { ...first, custom: { app: "peitho" } }),
    ], contract, parseExcluded(`| \`${did("e")}\` | test |`), ours, 1);
    expect(t).toEqual({ updated_at: 1, human_dids: 2, deal_dids: 2, challenge_dids: 1, rooms_opened: 1, rooms_completed: 1, challenge_attempts: 1, excluded_dids: 1, ...ours });
  });
});

describe("Turkish amounts", () => {
  it.each([["1.250,50", 125050], ["12,5", 1250], ["1250", 125000], ["1.250.000", 125000000]])("reads %s", (text, minor) =>
    expect(parseMinor(text, "TRY", "tr")).toBe(minor));
  it.each(["1,250.50", "12.50", "1,250", "1.25", "12,505"])("refuses %s", (text) => expect(parseMinor(text, "TRY", "tr")).toBeNull());
});
