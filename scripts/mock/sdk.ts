/** Replaces the T3N SDK in `npm run dev:mock` and `npm run test:e2e`. Never part of the real build. */
interface Credentials {
  email: string;
  getOtpCode: () => Promise<string>;
}
async function post<T>(path: string, body: object = {}): Promise<T> {
  const res = await fetch(`/t3n/mock/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json()) as T & { error?: string; reason?: string };
  if (!res.ok) throw Object.assign(new Error(`RPC Error: ${data.error}`), { reason: data.reason });
  return data;
}
export const fetchTrustedManifest = async () => ({});
export const loadWasmComponent = async () => ({});
export const getContractVersion = async () => "0.1.0";
export const createEmailOtpAuthInput = (credentials: Credentials) => credentials;
export const fanOutGrant = (grant: object, functions: string[]) => functions.map((f) => ({ ...grant, function: f }));

export class T3nClient {
  async handshake() {}
  async authenticate({ email, getOtpCode }: Credentials) {
    const { did } = await post<{ did: string }>("login", { email, code: await getOtpCode() });
    return { value: did };
  }
  getBalance = () => post<{ available: number }>("balance");
  submitUserInput = async () => ({});
  updateMemberDelegation = (grants: { function: string }[]) => post("grant", { functions: grants.map((g) => g.function) });
  executeAndDecode = async (r: { function_name: string; input: unknown }) =>
    (await post<{ ok: unknown }>("call", { fn: r.function_name, input: r.input })).ok;
}
