import { useSyncExternalStore } from "react";
import { LANGS, formatMoney, localeTag, type Lang } from "@peitho/shared";

const KEY = "peitho:lang";
const listeners = new Set<() => void>();

type Texts = Record<string, string>;
/** Each language is its own file, so a visitor downloads only the one they read. */
const files: Record<Exclude<Lang, "en">, () => Promise<{ default: Texts }>> = {
  de: () => import("./lang/de"),
  es: () => import("./lang/es"),
  fr: () => import("./lang/fr"),
  it: () => import("./lang/it"),
  pt: () => import("./lang/pt"),
  ru: () => import("./lang/ru"),
  ar: () => import("./lang/ar"),
  hi: () => import("./lang/hi"),
  id: () => import("./lang/id"),
  zh: () => import("./lang/zh"),
  ja: () => import("./lang/ja"),
  ko: () => import("./lang/ko"),
};
export const LANG_NAMES: Record<Lang, string> = {
  en: "English", de: "Deutsch", es: "Español", fr: "Français", it: "Italiano", pt: "Português",
  ru: "Русский", ar: "العربية", hi: "हिन्दी", id: "Bahasa Indonesia", zh: "简体中文", ja: "日本語", ko: "한국어",
};
export const isRtl = (l: Lang) => l === "ar";

function first(): Lang {
  try {
    const saved = LANGS.find((l) => l === localStorage.getItem(KEY));
    if (saved) return saved;
  } catch {
    // Private mode: follow the browser.
  }
  for (const wanted of navigator.languages) {
    const known = LANGS.find((l) => l === wanted.toLowerCase().split("-")[0]);
    if (known) return known;
  }
  return "en";
}

let current: Lang = "en";
let texts: Texts = {};
let asked = 0;

async function load(next: Lang): Promise<boolean> {
  const mine = ++asked;
  try {
    const found = next === "en" ? {} : (await files[next]()).default;
    if (mine !== asked) return false; // Another language was picked while this one loaded.
    texts = found;
    current = next;
    return true;
  } catch {
    return false; // Offline: stay in the language that is already here.
  }
}
/** Done once the first language is in, so the page never flashes English. */
export const ready: Promise<unknown> = typeof document === "undefined" ? Promise.resolve() : load(first());

export const lang = () => current;
/** For dates and plain numbers. */
export const locale = () => localeTag(current);
export const useLang = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), lang);

/** Switches in place: a reload would end the secure session. */
export async function setLang(next: Lang) {
  if (!(await load(next))) return;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // The choice lasts until the page is closed.
  }
  listeners.forEach((l) => l());
}

/** The English text is the key. web/test/i18n.test.ts fails if a language misses one. */
export function t(text: string, values: Record<string, string | number> = {}): string {
  return (texts[text] ?? text).replace(/\{(\w+)\}/g, (all: string, name: string) => String(values[name] ?? all));
}
export const money = (minor: number, currency: string) => formatMoney(minor, currency, current);
