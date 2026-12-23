import { beforeAll, expect, it, vi } from "vitest";

let router: typeof import("../src/router.tsx");
beforeAll(async () => {
  vi.stubGlobal("addEventListener", () => undefined);
  router = await import("../src/router.tsx");
});

it("goes back to the page someone signed in from", () => {
  for (const from of ["/room/" + "a".repeat(32), "/new?role=seller&title=A+b%26c", "/challenge"]) {
    expect(router.returnPath(new URL(router.signInPath(from), "https://x.test").search)).toBe(from);
  }
  expect(router.signInPath("/")).toBe("/signin");
  expect(router.returnPath("")).toBe("/rooms");
});
it("never leaves this site or loops", () => {
  for (const next of ["https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "javascript:alert(1)", "/signin", "/signin?next=/signin", "/"]) {
    expect(router.returnPath(`?next=${encodeURIComponent(next)}`), next).toBe("/rooms");
  }
});
