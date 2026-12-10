import type { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { tools } from "./tools";

// Over MCP the submit tool only validates, so it is exposed as validate_itinerary.
const NAMES = {
  search_places: "search_places",
  get_weather: "get_weather",
  get_travel: "get_travel",
  convert_currency: "convert_currency",
  get_holidays: "get_holidays",
  submit_itinerary: "validate_itinerary",
} as const;

export function registerTripTools(server: McpServer) {
  for (const [key, name] of Object.entries(NAMES)) {
    const t = tools[key as keyof typeof NAMES] as unknown as {
      description: string;
      inputSchema: z.ZodObject;
      execute: (input: unknown, o: unknown) => Promise<unknown>;
    };
    server.registerTool(
      name,
      { description: t.description, inputSchema: t.inputSchema },
      async (args: unknown) => {
        // No chatId: TripState is never read or written on this path.
        const out = await t.execute(args, { toolCallId: name, messages: [] });
        const isError = typeof out === "object" && out !== null && "error" in out;
        return { content: [{ type: "text" as const, text: JSON.stringify(out) }], isError };
      },
    );
  }
}
