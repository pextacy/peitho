import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, it } from "vitest";
import { createMcp } from "../../scripts/mcp.js";

async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([createMcp("https://peitho.example").connect(a), client.connect(b)]);
  return client;
}
it("has no tool that could carry a limit", async () => {
  const { tools } = await (await connect()).listTools();
  expect(tools.map((t) => t.name)).toEqual(["peitho_create_room", "peitho_room_status", "peitho_get_result"]);
  for (const tool of tools) {
    expect(tool.description).toContain("Never ask the user for their limit");
    expect(tool.inputSchema.additionalProperties).toBe(false);
    for (const [name, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
      expect((schema as { type?: string }).type).toBe("string");
      expect(name).not.toMatch(/limit|amount|min|max|price|budget/);
    }
  }
});
it("returns a link, and refuses extra fields and priced titles", async () => {
  const client = await connect();
  const create = (args: object) => client.callTool({ name: "peitho_create_room", arguments: { role: "seller", title: "Bakery site", ...args } });
  expect(JSON.stringify(await create({}))).toContain("https://peitho.example/new?role=seller&title=Bakery+site");
  expect(JSON.stringify(await create({ also: "start_day,work_days" }))).toContain("also=start_day%2Cwork_days");
  expect((await create({ title: "Site for $4000" })).isError).toBe(true);
  expect((await create({ limit: 4000 })).isError).toBe(true);
});
