/** Calls to our own server. No request built here ever contains a limit. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

/** Runs when our server no longer knows this browser, whichever request found out. */
let onSignedOut = () => {};
export const whenSignedOut = (run: () => void) => void (onSignedOut = run);

export async function api<T>(path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(0, "offline");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401 && data.error === "sign_in") onSignedOut();
  if (!res.ok) throw new ApiError(res.status, data.error ?? "server_error");
  return data;
}

export interface Config {
  contract: string | null;
  broker_did: string | null;
  chat: boolean;
  models: string[];
}
let config: Promise<Config> | null = null;
export const getConfig = () =>
  (config ??= api<Config>("/config").catch((e: unknown) => {
    config = null;
    throw e;
  }));
