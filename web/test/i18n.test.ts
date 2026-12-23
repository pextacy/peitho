import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LANGS } from "@peitho/shared";
import { TEXT } from "../src/copy.ts";
import { WORDS } from "../src/ui/Slips.tsx";

const src = fileURLToPath(new URL("../src", import.meta.url));
const files = globSync("**/*.{ts,tsx}", { cwd: src }).map((name) => ({ name, text: readFileSync(`${src}/${name}`, "utf8") }));
const used = new Set([
  ...files.flatMap(({ text }) => [...text.matchAll(/\bt\("((?:[^"\\]|\\.)+)"/g)].map((m) => m[1]!)),
  ...Object.values(TEXT),
  ...Object.values(WORDS),
]);
const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

// Words for "guaranteed", "anonymous", "unhackable" and "zero-knowledge", which the project never promises.
const FORBIDDEN =
  /anonym|garant|unhackbar|anónim|anônim|anonimo|inhackeable|zero.knowledge|гаранти|анонимн|مضمون|مجهول الهوية|गारंटी|गुमनाम|dijamin|保证|匿名|零知识|保証|ゼロ知識|보장|익명|영지식/i;
const others = LANGS.filter((l) => l !== "en");

describe.each(others)("interface in %s", async (code) => {
  const texts = ((await import(`../src/lang/${code}.ts`)) as { default: Record<string, string> }).default;
  it("covers every text, with nothing left over", () => {
    expect(used.size).toBeGreaterThan(150);
    expect([...used].filter((k) => !(k in texts))).toEqual([]);
    expect(Object.keys(texts).filter((k) => !used.has(k))).toEqual([]);
  });
  it("keeps every placeholder and leaves nothing blank", () => {
    for (const [en, text] of Object.entries(texts)) {
      expect(holes(text), en).toEqual(holes(en));
      expect(text.trim(), en).not.toBe("");
    }
  });
  it("makes no forbidden promise", () => {
    expect(Object.values(texts).filter((v) => FORBIDDEN.test(v))).toEqual([]);
  });
});

it("leaves no bare English sentence in a page", () => {
  const bare = files.flatMap(({ name, text }) => [...text.matchAll(/>\s*([A-Z][a-z']+ [a-z][^<>{}=;]*)</g)].map((m) => `${name}: ${m[1]}`));
  expect(bare).toEqual([]);
});
