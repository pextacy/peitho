/** Two people use the local client against the real contract rules, with no Peitho page or API involved. */
import { MOCK_CODE, startMock } from "../scripts/mock/server.ts";
import { readCommand, runCli } from "../scripts/cli-core.ts";

const mock = await startMock(0);
async function person(email: string, limits: string[]) {
  const post = (path: string, body: object, cookie = "") =>
    fetch(`${mock.url}/t3n/mock/${path}`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  const cookie = (await post("login", { email, code: MOCK_CODE })).headers.get("set-cookie")!.split(";")[0]!;
  const lines: string[] = [];
  const run = async (...argv: string[]) => {
    await runCli(readCommand(argv), {
      call: async <T>(fn: string, input: object) => {
        const r = (await (await post("call", { fn, input }, cookie)).json()) as { ok?: T; error?: string };
        if (r.error) throw new Error(r.error);
        return r.ok as T;
      },
      hidden: async () => limits.shift()!,
      print: (line) => void lines.push(line),
    });
    return lines.join("\n");
  };
  return run;
}
try {
  const seller = await person("cli-seller@example.com", ["900", "800"]);
  const buyer = await person("cli-buyer@example.com", ["850", "850"]);
  const invite = /[0-9a-f]{32}#[0-9a-f]{64}/.exec(await seller("open", "--role", "seller", "--mode", "fair_draw", "--step", "10"))![0];
  const room = invite.slice(0, 32);
  if (!(await buyer("join", invite)).includes("your ranges don't overlap")) throw new Error("round 1 should not match");
  await seller("seal", room);
  const text = await buyer("seal", room);
  const price = Number(/The price drawn is \$(\d+)/.exec(text)?.[1]);
  if (!text.includes("Round 2: your ranges overlap") || price < 800 || price > 850 || price % 10) throw new Error("round 2 should match with a price");
  if (!(await seller("answer", room)).includes(`$${price}.`)) throw new Error("both should see the same price");
  if (mock.apiTraffic.length) throw new Error("the client must not use our server");
  console.log("PASS local client");
} catch (e) {
  console.log(`FAIL local client: ${(e as Error).message}`);
  process.exitCode = 1;
}
mock.stop();
process.exit();
