import { describe, expect, it } from "vitest";
import { LANGS, formatMoney, mentionsAmount, parseMinor, removeAmounts } from "@peitho/shared";
import vectors from "../../contract/tests/vectors.json" with { type: "json" };
import { challengeFloor, seedHash } from "../../scripts/challenge-floor.js";
import { leaked } from "../src/llm.js";
import { countTraction, parseExcluded, parseSeasons } from "../src/traction.js";
import { challengeFloor as browserFloor, seedHash as browserHash } from "../../web/src/floor.js";
import { fairDraw } from "./rules.js";

describe("vectors shared with contract/tests/logic.rs", () => {
  it.each(vectors.draws)("draws $price", (v) => expect(fairDraw(v)).toBe(v.price));
  it.each(vectors.floors)("floor $floor in the browser", async (v) => {
    expect(await browserFloor(v.seed, v.did, v.attempt, v.nonce)).toBe(v.floor);
    expect(await browserHash(v.seed)).toBe(seedHash(v.seed));
  });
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
    expect(formatMoney(71550, "EUR", "de")).toBe("715,50 €");
    expect(formatMoney(71500, "USD")).toBe("$715");
    expect(formatMoney(71550, "USD")).toBe("$715.50");
  });
});

describe("amount guard", () => {
  it.each(["my limit is 4500", "I'd take $80", "80 eur", "5k is fine", "4 500", "１２００ please", "$ 9", "80,5", "8 dollars", "USD 8", "9 CHF", "TRY 8", "5m", "٤٥٠٠", "4\u200b5\u200b0"])("catches %s", (t) => {
    expect(mentionsAmount(t)).toBe(true);
    expect(mentionsAmount(removeAmounts(t))).toBe(false);
  });
  it.each([
    "5 mil", "5 millones", "5 mil reais", "8 Tausend", "5 mille", "5 mila euro", "5 тысяч", "5 тыс.", "5к", "5 рублей", "5 آلاف", "٥ آلاف", "5 हज़ार", "५ लाख",
    "5 ribu", "5 juta", "5千", "5万円", "预算5万", "5만원", "5천", "₩ 5", "₹5", "5 ₽", "5 millions", "евро 5",
  ])("catches %s, in the app's other languages", (t) => {
    expect(mentionsAmount(t)).toBe(true);
    expect(mentionsAmount(removeAmounts(t))).toBe(false);
  });
  it.each(["2 opciones", "3 semanas", "2 недели", "в 5 к вам", "2週間", "2주", "3 रूम", "2 minggu", "3 Millimeter", "3 أسابيع"])("allows %s, which is no price", (t) => expect(mentionsAmount(t)).toBe(false));
  it.each(["what happens next?", "is round 2 allowed", "Website for the bakery", "try 2 options", "a 5 metre banner"])("allows %s", (t) => expect(mentionsAmount(t)).toBe(false));
});

describe("leak detection", () => {
  it.each([["It's $715.", 71500], ["715 dollars", 71500], ["$715.00!", 71500], ["७१५ डॉलर", 71500], ["٧١٥ دولار", 71500]])("finds %s", (t, f) => expect(leaked(t, f)).toBe(true));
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
    const ours = { echo_tries: 0, echo_leaks: 0, credits_given: 5, funnel: { signed_in: 0, opened: 3, joined: 2, sealed: 2, answered: 1 } };
    const t = countTraction([
      row(did("a"), "open-room"), seal, seal, row(did("a"), "seal"), row(did("b"), "seal"), row(did("a"), "challenge-start"),
      row(did("c"), "seal", { outcome: "error" }), row(did("d"), "seal", { contract: "z:other:peitho" }), row(did("e"), "seal"),
      row(did("a"), "evaluate", { ...first, custom: { first: "true" } }), row(did("a"), "evaluate", { ...first, custom: { app: "peitho" } }),
    ], contract, parseExcluded(`| \`${did("e")}\` | test |`), ours, 1);
    expect(t).toEqual({ updated_at: 1, human_dids: 2, deal_dids: 2, challenge_dids: 1, rooms_opened: 1, rooms_completed: 1, challenge_attempts: 1, excluded_dids: 1, ...ours });
  });
});

describe("German amounts", () => {
  it.each([["1.250,50", 125050], ["12,5", 1250], ["1250", 125000], ["1.250.000", 125000000]])("reads %s", (text, minor) =>
    expect(parseMinor(text, "EUR", "de")).toBe(minor));
  it.each(["1,250.50", "12.50", "1,250", "1.25", "12,505"])("refuses %s", (text) => expect(parseMinor(text, "EUR", "de")).toBeNull());
});

describe("amounts in every language", () => {
  it.each(LANGS)("reads back what it writes in %s", (lang) => {
    for (const minor of [1250, 125050, 12500050, 1234567800]) {
      const shown = formatMoney(minor, "USD", lang).replace(/^\D+|\D+$/g, "");
      expect(parseMinor(shown, "USD", lang), shown).toBe(minor);
    }
  });
  it.each([["1 250,50", "fr", 125050], ["1.250,50", "de", 125050], ["12,50,000", "hi", 125000000], ["١٢٥٠", "ar", 125000], ["1,250.50", "ar", 125050], ["１２５０", "ja", 125000]] as const)(
    "reads %s in %s", (text, lang, minor) => expect(parseMinor(text, "USD", lang)).toBe(minor));
  it.each([["1,250.50", "de"], ["12.50", "es"], ["1.250", "fr"], ["1.250,50", "zh"], ["12 50", "fr"], ["12,50,00", "hi"], ["1 250", "en"]] as const)(
    "refuses %s in %s", (text, lang) => expect(parseMinor(text, "USD", lang)).toBeNull());
});

it("reads the published seasons, with a seed only once it is out", () => {
  const [a, b] = ["a".repeat(64), "b".repeat(64)];
  const table = `| Season | Opened | SHA-256 | Seed |\n|---|---|---|---|\n| 1 | 2026-12-23 | \`${a}\` | \`${b}\` |\n| 2 | 2026-12-24 | \`${b}\` | not yet |\n`;
  expect(parseSeasons(table)).toEqual([{ season: 2, opened: "2026-12-24", hash: b, seed: null }, { season: 1, opened: "2026-12-23", hash: a, seed: b }]);
});
