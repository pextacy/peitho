import { afterEach, beforeAll, expect, it, vi } from "vitest";

let session: typeof import("../src/t3n/session.ts");
beforeAll(async () => {
  session = await import("../src/t3n/session.ts");
});
afterEach(() => vi.unstubAllGlobals());

/** Our server answers with these states in order. Credits arrive with "done". */
function account(states: string[]) {
  let state = "";
  vi.stubGlobal("fetch", async () => {
    state = states.shift() ?? state;
    return new Response(JSON.stringify({ state }), { headers: { "content-type": "application/json" } });
  });
  const submitUserInput = vi.fn(async (_: { profile: object }) => ({}));
  const client = { getBalance: async () => ({ available: state === "done" ? 600 : 0 }), submitUserInput };
  return { submitUserInput, get: () => session.ensureCredits({ client, did: "did:t3n:a" } as never, 500) };
}

it("creates a missing profile with a placeholder name, then gets the credits", async () => {
  const a = account(["no_profile", "done"]);
  await a.get();
  expect(a.submitUserInput).toHaveBeenCalledExactlyOnceWith({ profile: { first_name: "Peitho", last_name: "Guest" } });
});
it("never writes over a profile when something else failed", async () => {
  const a = account(["failed"]);
  await expect(a.get()).rejects.toThrow("sponsorship_failed");
  expect(a.submitUserInput).not.toHaveBeenCalled();
});
