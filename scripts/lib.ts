import { readFileSync, writeFileSync } from "node:fs";
import {
  T3nClient,
  createEthAuthInput,
  eth_get_address,
  fetchTrustedManifest,
  getNodeUrl,
  loadWasmComponent,
  metamask_sign,
  setEnvironment,
} from "@terminal3/t3n-sdk";

export const ENV_FILE = new URL("../.env", import.meta.url);

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is empty. Fill it in .env (see docs/setup.md).`);
  return value;
}

/** Saves a value to .env at once, so a later failure cannot lose it. */
export function saveEnv(name: string, value: string): void {
  const text = readFileSync(ENV_FILE, "utf8");
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "m");
  const next = pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`;
  writeFileSync(ENV_FILE, next, { mode: 0o600 });
  process.env[name] = value;
}

export async function connectWithKey(key: string, baseUrl?: string) {
  setEnvironment("testnet");
  const url = baseUrl ?? getNodeUrl();
  const address = eth_get_address(key);
  const client = new T3nClient({
    baseUrl: url,
    trustAnchor: await fetchTrustedManifest("testnet", { baseUrl: url }),
    wasmComponent: await loadWasmComponent(),
    handlers: { EthSign: metamask_sign(address, undefined, key) },
  });
  await client.handshake();
  const did = (await client.authenticate(createEthAuthInput(address))).value;
  return { client, did, address };
}

export const available = async (client: T3nClient) => (await client.getBalance()).available;

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Runs a step and prints its delay and what it cost the payer. */
export async function measure<T>(name: string, payer: T3nClient, step: () => Promise<T>): Promise<T | undefined> {
  const before = await available(payer);
  const start = performance.now();
  let result: T | undefined;
  let outcome = "ok";
  try {
    result = await step();
  } catch (e) {
    outcome = `failed: ${errorText(e).slice(0, 200)}`;
  }
  const ms = Math.round(performance.now() - start);
  console.log(`| ${name} | ${outcome} | ${ms} | ${before - (await available(payer))} |`);
  return result;
}
