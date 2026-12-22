import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
addEventListener("popstate", notify);

export function navigate(path: string) {
  history.pushState(null, "", path);
  scrollTo(0, 0);
  notify();
}
export const usePath = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => location.pathname);

/** Moves between pages without a reload, which would end the secure session. */
export function Link(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  function click(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(props.href);
  }
  return <a {...props} onClick={click} />;
}
