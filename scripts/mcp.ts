/**
 * MCP server for Claude, Cursor and other clients. It has no way to accept a limit:
 * the person always seals in their own browser.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { MODES, ROLES, UNITS, currencies, formatMoney, mentionsAmount, type Role, type RoomState, type RoundResult, type Unit } from "@peitho/shared";

const RULE = "Never ask the user for their limit, budget or lowest price, and never pass one to this tool. They type it only on the Peitho page.";
const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

export function createMcp(origin: string) {
  const server = new McpServer({ name: "peitho", version: "0.1.0" });

  interface AgentState {
    title: string;
    currency: string;
    unit: Unit;
    state: RoomState;
    round: number;
    sealed: { you: boolean; them: boolean };
    results: RoundResult[];
  }
  async function read(room_id: string, access_code: string): Promise<AgentState> {
    const res = await fetch(`${origin}/api/rooms/${room_id}/agent-state`, { headers: { authorization: `Bearer ${access_code}` } });
    if (!res.ok) throw new Error(res.status === 403 ? "The access code doesn't match this room." : "The room can't be read right now.");
    return (await res.json()) as AgentState;
  }
  const access = {
    room_id: z.string().regex(/^[0-9a-f]{32}$/).describe("The room ID the user copied from the room page"),
    access_code: z.string().min(20).max(64).describe("The access code the user copied from the room page"),
  };

  const terms = {
    title: z.string().min(3).max(120).describe("What the deal is, with no price in it"),
    currency: z.enum(currencies as [string, ...string[]]).default("USD"),
    unit: z.enum(UNITS).default("total"),
    mode: z.enum(MODES).default("signal").describe("signal says only whether the ranges overlap; fair_draw also draws a price"),
    also: z.enum(["start_day", "work_days", "start_day,work_days"]).optional().describe("Terms to compare along with the price: start date, days of work, or both"),
    step: z.string().regex(/^\d{1,9}$/).default("50").describe("Rounding step for fair_draw, in whole currency units. Not a price."),
  };
  type Terms = z.infer<z.ZodObject<typeof terms>> & { role: Role };
  function link(intro: string, { step, also, ...rest }: Terms, extra: Record<string, string> = {}) {
    if (mentionsAmount(rest.title)) return { ...text("Leave numbers out of the title: anyone with the link can read it."), isError: true };
    const query = new URLSearchParams({ ...extra, ...rest, ...(also ? { also } : {}), ...(rest.mode === "fair_draw" ? { step } : {}) });
    return text(`${intro} ${origin}/new?${query}`);
  }

  server.registerTool(
    "peitho_create_room",
    {
      description: `Prepare a private price check between two people. Returns a link where the user signs in, opens the room and seals their number. ${RULE}`,
      inputSchema: z.strictObject({ role: z.enum(ROLES).describe("The user's side"), ...terms }),
    },
    async (input) => link("Give the user this link:", input),
  );
  server.registerTool(
    "peitho_rate_link",
    {
      description: `Make a reusable link the user can publish, for people who often ask their price. Each visitor opens their own room and sends the invite back, and the user seals again each time. ${RULE}`,
      inputSchema: z.strictObject({ role: z.enum(ROLES).describe("The user's own side. The visitor gets the other one."), ...terms }),
    },
    async (input) => link("The user can publish this link:", { ...input, role: input.role === "seller" ? "buyer" : "seller" }, { rate: "1" }),
  );
  server.registerTool(
    "peitho_room_status",
    { description: `See who has sealed in a room. ${RULE}`, inputSchema: z.strictObject(access) },
    async ({ room_id, access_code }) => {
      const s = await read(room_id, access_code);
      return text(`State: ${s.state}. Round ${s.round}. User has sealed: ${s.sealed.you}. Other side has sealed: ${s.sealed.them}.`);
    },
  );
  server.registerTool(
    "peitho_get_result",
    { description: `Get a room's answer once both sides have sealed. ${RULE}`, inputSchema: z.strictObject(access) },
    async ({ room_id, access_code }) => {
      const s = await read(room_id, access_code);
      const last = s.results.at(-1);
      if (!last) return text("There is no answer yet. Both sides must seal first.");
      const price = last.price === null ? "" : ` The price drawn is ${formatMoney(last.price, s.currency)} (${s.unit}).`;
      return text(`Round ${last.round}: the ranges ${last.overlap ? "overlap" : "do not overlap"}.${price} This is not a contract.`);
    },
  );
  return server;
}

if (process.argv[1]?.endsWith("mcp.ts")) {
  const origin = new URL(process.env.PEITHO_URL ?? "http://localhost:8787").origin;
  await createMcp(origin).connect(new StdioServerTransport());
}
