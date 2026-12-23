import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
addEventListener("popstate", notify);

export function navigate(path: string, replace = false) {
  history[replace ? "replaceState" : "pushState"](null, "", path);
  scrollTo(0, 0);
  notify();
}
export const usePath = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => location.pathname.replace(/(.)\/+$/, "$1"));

/** Where "Sign in" in the header leads. It remembers the page, so a guest gets back to their room. */
export const signInPath = (from: string) => (/^\/(signin)?$/.test(from) ? "/signin" : `/signin?next=${encodeURIComponent(from)}`);
/** Only a path on this site: the address bar can hold anything. */
export function returnPath(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  return /^\/(?![/\\]|signin)[^\s\\]+$/.test(next) ? next : "/rooms";
}

/** Moves between pages without a reload, which would end the secure session. */
export function Link(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  function click(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(props.href);
  }
  return <a {...props} onClick={click} />;
}
