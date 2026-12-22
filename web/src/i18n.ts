import { useSyncExternalStore } from "react";
import { formatMoney, type Lang } from "@peitho/shared";
import { tr } from "./tr";

const KEY = "peitho:lang";
const listeners = new Set<() => void>();

function first(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "tr") return saved;
  } catch {
    // Private mode: follow the browser.
  }
  return navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en";
}
let current: Lang = typeof navigator === "undefined" ? "en" : first();

export const lang = () => current;
export const useLang = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), lang);

/** Switches in place: a reload would end the secure session. */
export function setLang(next: Lang) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // The choice lasts until the page is closed.
  }
  listeners.forEach((l) => l());
}

/** The English text is the key. web/test/i18n.test.ts fails if a Turkish entry is missing. */
export function t(text: string, values: Record<string, string | number> = {}): string {
  const found = current === "tr" ? (tr[text] ?? text) : text;
  return found.replace(/\{(\w+)\}/g, (all: string, name: string) => String(values[name] ?? all));
}
export const money = (minor: number, currency: string) => formatMoney(minor, currency, current);
