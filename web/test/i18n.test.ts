import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TEXT } from "../src/copy.ts";
import { tr } from "../src/tr.ts";
import { WORDS } from "../src/ui/Slips.tsx";

const src = fileURLToPath(new URL("../src", import.meta.url));
const files = globSync("**/*.{ts,tsx}", { cwd: src }).map((name) => ({ name, text: readFileSync(`${src}/${name}`, "utf8") }));
const used = new Set([
  ...files.flatMap(({ text }) => [...text.matchAll(/\bt\("((?:[^"\\]|\\.)+)"/g)].map((m) => m[1]!)),
  ...Object.values(TEXT),
  ...Object.values(WORDS),
]);
const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

describe("Turkish interface", () => {
  it("covers every text, with nothing left over", () => {
    expect(used.size).toBeGreaterThan(150);
    expect([...used].filter((k) => !(k in tr))).toEqual([]);
    expect(Object.keys(tr).filter((k) => !used.has(k))).toEqual([]);
  });
  it("keeps every placeholder", () => {
    for (const [en, text] of Object.entries(tr)) expect(holes(text), en).toEqual(holes(en));
  });
  it("leaves no bare English sentence in a page", () => {
    const bare = files.flatMap(({ name, text }) => [...text.matchAll(/>\s*([A-Z][a-z']+ [a-z][^<>{}=;]*)</g)].map((m) => `${name}: ${m[1]}`));
    expect(bare).toEqual([]);
  });
  it("makes no forbidden promise", () => {
    expect(Object.values(tr).join("\n")).not.toMatch(/garanti|anonim|kırılamaz|hacklenemez|sıfır bilgi/i);
  });
});
