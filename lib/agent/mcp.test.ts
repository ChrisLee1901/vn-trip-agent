import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { expect, it, vi } from "vitest";
import { draftDaLat2Days } from "../trip/fixtures";
import { registerTripTools } from "./mcp";

const getRedis = vi.hoisted(() => vi.fn(() => null));
vi.mock("../redis", () => ({ getRedis }));

async function connect() {
  const server = new McpServer({ name: "test", version: "0" });
  registerTripTools(server);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  const client = new Client({ name: "c", version: "0" });
  await client.connect(ct);
  return client;
}
const text = (r: unknown) => JSON.parse((r as { content: { text: string }[] }).content[0].text);

it("lists the 6 trip tools", async () => {
  const { tools } = await (await connect()).listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(
    [
      "convert_currency",
      "get_holidays",
      "get_travel",
      "get_weather",
      "search_places",
      "validate_itinerary",
    ].sort(),
  );
});

it("search_places returns places", async () => {
  const r = await (await connect()).callTool({
    name: "search_places",
    arguments: { destination: "Huế" },
  });
  expect(text(r).places.length).toBeGreaterThan(0);
});

it("validate_itinerary works without chatId and never touches Redis", async () => {
  const r = await (await connect()).callTool({
    name: "validate_itinerary",
    arguments: { draft: draftDaLat2Days },
  });
  const out = text(r);
  expect(out.error).toBeUndefined();
  expect(out.itinerary).toBeDefined();
  expect(getRedis).not.toHaveBeenCalled();
});
