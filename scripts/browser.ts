/**
 * Runs the real app in Chromium and WebKit against testnet, through our proxy:
 *  1. The built page loads, reaches the email form and fits at 375 px.
 *  2. The browser client signs in with the saved test key and makes encrypted calls.
 * Email codes need a real inbox, so that step is tested by hand.
 */
import { mkdir } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { chromium, devices, webkit } from "playwright";
import { createServer } from "vite";
import { createApp } from "../server/src/app.ts";
import { openDb } from "../server/src/db.ts";
import { required } from "./lib.ts";

const key = required("T3N_TEST_KEY");
const shots = new URL("../.cache/screenshots/", import.meta.url);
await mkdir(shots, { recursive: true });

const app = createApp({ db: openDb(":memory:"), brokerDid: "", contract: "", webRoot: "web/dist" });
const server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" });
await new Promise((resolve) => server.once("listening", resolve));
const built = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const vite = await createServer({
  root: "web",
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0, proxy: { "/t3n": built, "/api": built } },
});
await vite.listen();
const dev = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}`;

async function run(name: string, type: typeof chromium, device: object) {
  const browser = await type.launch();
  try {
    const context = await browser.newContext({ ...device, locale: "en-US", viewport: { width: 375, height: 667 } });
    const problems: string[] = [];
    const page = await context.newPage();
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

    const start = Date.now();
    await page.goto(`${built}/new?title=Test+room`);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Your email").waitFor({ timeout: 30_000 });
    const ready = Date.now() - start;
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    // Playwright's screenshot injects a style that our CSP rightly blocks, so stop listening first.
    const pageProblems = [...problems];
    await page.screenshot({ path: new URL(`${name}.png`, shots).pathname });

    const second = await context.newPage();
    await second.goto(`${dev}/`);
    const session = await second.evaluate(async (secret) => {
      const sdkPath = "/src/t3n/session.ts";
      const { connect, sdk: sdkModule } = await import(/* @vite-ignore */ sdkPath);
      const sdk = await sdkModule();
      const address = sdk.eth_get_address(secret);
      const t = performance.now();
      const client = await connect({ EthSign: sdk.metamask_sign(address, undefined, secret) });
      const did = (await client.authenticate(sdk.createEthAuthInput(address))).value;
      const balance = await client.getBalance();
      return { did, available: balance.available, ms: Math.round(performance.now() - t) };
    }, key);
    const ok = pageProblems.length === 0 && !overflow && session.did.startsWith("did:t3n:");
    return { ok, line: `${ok ? "PASS" : "FAIL"} ${name}: email form after ${ready} ms; sign-in and balance call ${session.ms} ms; overflow ${overflow}; problems ${JSON.stringify(pageProblems)}` };
  } catch (e) {
    return { ok: false, line: `FAIL ${name}: ${(e as Error).message.slice(0, 600)}` };
  } finally {
    await browser.close();
  }
}

const results = await Promise.all([
  run("chromium-android", chromium, devices["Pixel 7"]!),
  run("webkit-iphone", webkit, devices["iPhone 15"]!),
]);
results.forEach((r) => console.log(r.line));
await vite.close();
server.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);
