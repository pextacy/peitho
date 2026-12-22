/**
 * Peitho without our web page: the limit goes from this terminal straight to the T3N node.
 * Set PUBLIC_CONTRACT, or PEITHO_URL to read the contract's name from a Peitho server.
 */
import { T3nClient, createEmailOtpAuthInput, fetchTrustedManifest, getContractVersion, getNodeUrl, loadWasmComponent, setEnvironment } from "@terminal3/t3n-sdk";
import { errorCode } from "@peitho/shared";
import { ask } from "./ask.ts";
import { UsageError, readCommand, runCli } from "./cli-core.ts";

try {
  const command = readCommand(process.argv.slice(2));
  let contract = process.env.PUBLIC_CONTRACT;
  if (!contract && process.env.PEITHO_URL) {
    const res = await fetch(new URL("/api/config", process.env.PEITHO_URL));
    contract = ((await res.json()) as { contract: string | null }).contract ?? "";
  }
  if (!contract || !/^z:[0-9a-f]{40}:peitho$/.test(contract)) throw new UsageError("Set PUBLIC_CONTRACT or PEITHO_URL first. The contract may not be registered yet.");
  if (!process.stdin.isTTY) throw new UsageError("Run this in a terminal, so your number can be typed without showing it.");

  setEnvironment("testnet");
  const baseUrl = getNodeUrl();
  console.log("Checking the enclave…");
  const client = new T3nClient({ baseUrl, trustAnchor: await fetchTrustedManifest("testnet", { baseUrl }), wasmComponent: await loadWasmComponent() });
  await client.handshake();
  const email = (await ask("Your email: ")).trim();
  const did = (await client.authenticate(createEmailOtpAuthInput({ email, getOtpCode: async () => (await ask("Code from the email: ")).trim() }))).value;
  console.log(`Signed in as ${did}`);
  if ((await client.getBalance()).available === 0) throw new UsageError("This account has no credits. Send its DID to the Peitho team to get some, then try again.");
  const contract_version = await getContractVersion(baseUrl, contract);
  await runCli(command, {
    call: (function_name, input) => client.executeAndDecode({ contract_id: contract, contract_version, function_name, input }),
    hidden: (question) => ask(question, true),
    print: console.log,
  });
  process.exit(0);
} catch (e) {
  // Only our own words and the contract's error code: other text could quote an input.
  const code = errorCode(e);
  console.error(e instanceof UsageError ? e.message : code ? `Refused: ${code}` : "That didn't work. Check your connection and try again.");
  process.exit(1);
}
