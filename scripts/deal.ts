/**
 * One whole deal on testnet through the real pages, server, proxy and broker, in one browser.
 * The seller is the organisation admin (a test key cannot hold credits), the buyer our test agent.
 * Also takes a number back, checks the broker's permission, and searches everything our server
 * handled for the sealed number. Costs the admin about 1,100 credits, and the two agents about 700 of theirs.
 *   npm run t3:deal
 *   npm run t3:deal -- --permission    only read and take back the broker's permission
 */
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import { getContractVersion, getNodeUrl, invoke } from "@terminal3/t3n-sdk";
import { chromium, devices, type Page } from "playwright";
import { createServer } from "vite";
import { createApp } from "../server/src/app.ts";
import { createBroker } from "../server/src/broker.ts";
import { openDb } from "../server/src/db.ts";
import { parseExcluded } from "../server/src/traction.ts";
import { errorCode } from "@peitho/shared";
import { errorText, required } from "./lib.ts";

const adminKey = required("T3N_API_KEY");
const contract = required("PUBLIC_CONTRACT");
const brokerDid = required("BROKER_DID");
const buyerDid = required("TEST_PARTY_DID");
const buyerKey = required("TEST_PARTY_KEY");
const excluded = parseExcluded(await readFile(new URL("../docs/excluded-dids.md", import.meta.url), "utf8"));
for (const did of [brokerDid, buyerDid]) if (!excluded.has(did)) throw new Error(`Add to docs/excluded-dids.md first: ${did}`);

const permissionOnly = process.argv.includes("--permission");
const version = await getContractVersion(getNodeUrl(), contract);
const folder = await mkdtemp(join(tmpdir(), "peitho-deal-"));
const db = openDb(join(folder, "db.sqlite"));
/** Everything our own server receives, sends on or prints. */
const seen: string[] = [];
for (const name of ["log", "error"] as const) {
  const real = console[name];
  console[name] = (...args: unknown[]) => (seen.push(args.join(" ")), real(...args));
}
const app = createApp({
  db, contract, brokerDid, broker: createBroker({ apiKey: required("BROKER_API_KEY"), contract, version }),
  fetchImpl: async (url, init) => {
    seen.push(url, JSON.stringify([...new Headers(init.headers)]), Buffer.from((init.body as ArrayBuffer | undefined) ?? new ArrayBuffer(0)).toString("latin1"));
    const res = await fetch(url, init);
    seen.push(await res.clone().text());
    return res;
  },
});
const server = serve({
  fetch: async (req: Request) => {
    seen.push(req.url, await req.clone().text());
    return app.fetch(req);
  },
  port: 0, hostname: "127.0.0.1",
});
await new Promise((r) => server.once("listening", r));
const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const vite = await createServer({ root: "web", logLevel: "error", server: { host: "127.0.0.1", port: 0, proxy: { "/t3n": api, "/api": api } } });
await vite.listen();
const web = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}`;

const CANARY = "4137.61";
let failed = false;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  failed ||= !ok;
};
const button = (page: Page, name: string) => page.getByRole("button", { name });
const buyer = <T>(function_name: string, input: object) =>
  invoke({ baseUrl: getNodeUrl(), apiKey: buyerKey, request: { contract_id: contract, contract_version: version, function_name, input } }) as Promise<T>;

/** Free: asks for a room that does not exist, or reads the reason a real call was refused. */
async function brokerRefusal(on_behalf_of: string, room_id = "0".repeat(32)): Promise<string> {
  let body = "";
  const allowed = await invoke({
    baseUrl: getNodeUrl(), apiKey: required("BROKER_API_KEY"),
    request: { contract_id: contract, contract_version: version, function_name: "status", input: { room_id }, pii_did: on_behalf_of },
    fetch: async (...args: Parameters<typeof fetch>) => {
      const res = await fetch(...args);
      body = await res.clone().text();
      return res;
    },
  }).then(() => "allowed", (e: unknown) => errorCode(e) ?? "refused");
  return /member_delegation_not_found|function_not_delegated/.test(body) ? "no permission" : allowed;
}

const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices["Pixel 7"]!, locale: "en-US", viewport: { width: 375, height: 667 } })).newPage();
page.setDefaultTimeout(45_000);
page.on("pageerror", (e) => check(`no page error: ${e.message}`, false));
const shots = new URL("../.cache/screenshots/", import.meta.url);
await mkdir(shots, { recursive: true });

// Text, not functions: tsx would add helpers the page does not have.
const balance = () => page.evaluate("window.session.client.getBalance().then((b) => b.available / 1e6)") as Promise<number>;
let last = 0;
let allowedBefore = "";
async function step(name: string, run: () => Promise<unknown>) {
  const start = Date.now();
  await run();
  const now = await balance();
  console.log(`     ${name}: ${((Date.now() - start) / 1000).toFixed(1)} s, ${Math.round(last - now)} credits`);
  last = now;
}
try {
  await page.goto(`${web}/new?role=seller&mode=fair_draw&step=50&title=Testnet+check`);
  await button(page, "Continue").click();
  await page.getByLabel("Your email").waitFor();
  const did = (await page.evaluate(`(async (key) => {
    const { connect, adopt, sdk } = await import("/src/t3n/session.ts");
    const s = await sdk();
    const address = s.eth_get_address(key);
    const client = await connect({ EthSign: s.metamask_sign(address, undefined, key) });
    const did = (await client.authenticate(s.createEthAuthInput(address))).value;
    window.session = { client, did };
    adopt(window.session);
    return did;
  })(${JSON.stringify(adminKey)})`)) as string;
  if (!excluded.has(did)) throw new Error("The seller is not in docs/excluded-dids.md");
  last = await balance();
  console.log(`Seller has ${Math.round(last)} credits`);

  allowedBefore = await brokerRefusal(did);
  if (allowedBefore === "insufficient_credit") throw new Error("The broker has no credits. Fund it before spending more: npm run t3:setup -- --fund=900");
  if (!permissionOnly) await deal(did);
  await permission(did);
} catch (e) {
  check(`finished: ${errorText(e).slice(0, 500)}`, false);
  await page.screenshot({ path: new URL("testnet-FAIL.png", shots).pathname, fullPage: true }).catch(() => undefined);
}

async function deal(did: string) {
  const field = page.getByLabel(/^The least you'd/);
  const seal = async () => {
    await field.fill(CANARY);
    await button(page, "Seal my number").click();
    await page.getByText("Waiting for the other side").waitFor();
  };
  await step("open the room and allow the broker", async () => {
    await button(page, "Allow and open the room").click();
    await field.waitFor();
  });
  const room_id = new URL(page.url()).pathname.split("/")[2]!;
  const invite_secret = (await page.evaluate(`localStorage.getItem("peitho:invite:${room_id}")`)) as string;
  check("the broker read the room and our server saved it", db.room(room_id)?.creator_did === did);
  await step("seal", seal);
  await step("take the number back", async () => {
    await button(page, "Withdraw my number").click();
    await field.waitFor();
  });
  await step("seal again", seal);

  await buyer("join-room", { room_id, invite_secret });
  await buyer("seal", { room_id, round: 1, amount: 528143, nonce: randomBytes(32).toString("hex") });
  await button(page, "Check now").click();
  await page.getByText("Your ranges overlap.").waitFor();
  const price = Number((await page.locator(".answer .price").innerText()).replace(/[$,]/g, ""));
  check("the drawn price fits both limits and the step", price >= 4137.61 && price <= 5281.43 && price % 50 === 0);
  const end = await buyer<{ state: string; sealed: { you: boolean; them: boolean }; results: { price: number }[] }>("status", { room_id });
  check("both seals are gone and the buyer sees the same price", end.state === "settled" && !end.sealed.you && !end.sealed.them && end.results[0]?.price === price * 100);
  await page.screenshot({ path: new URL("testnet-result.png", shots).pathname, fullPage: true });

  await page.getByRole("link", { name: "My rooms" }).click();
  await page.getByText("Finished: your ranges overlap").waitFor();
  check("the broker gave the answer, so My rooms knows it", db.myRooms(did)[0]?.state === "settled");

  const files = await Promise.all((await readdir(folder)).map((f) => readFile(join(folder, f), "latin1")));
  const all = [...seen, ...files].join("\n");
  const secret = '"amount":413761';
  const hidden = [secret, CANARY, "4,137.61", Buffer.from(secret).toString("hex"),
    ...[0, 1, 2].map((pad) => Buffer.concat([Buffer.alloc(pad), Buffer.from(secret)]).toString("base64").slice(pad ? 4 : 0).replace(/=+$/, "").slice(0, -1))];
  check("the search can see the traffic", all.includes("Testnet check") && all.includes("/api/rpc") && all.includes(room_id));
  check("the sealed number is nowhere in our server's traffic, log or database", !hidden.some((h) => all.includes(h)));
  check("neither is the invite secret", !all.includes(invite_secret));
}

async function permission(did: string) {
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await page.getByText("The broker can check your rooms for a match until").waitFor();
  check("the account page reads the broker's permission", true);
  last = await balance();
  await step("take the permission back", async () => {
    await button(page, "Take the permission back").click();
    await page.getByText("The broker has no permission from you.").waitFor();
  });
  const after = await brokerRefusal(did);
  check(`the broker was allowed before (${allowedBefore}) and is refused now (${after})`, allowedBefore === "room_not_found" && after === "no permission");
}
await browser.close();
await vite.close();
server.close();
db.close();
await rm(folder, { recursive: true });
process.exit(failed ? 1 : 0);
