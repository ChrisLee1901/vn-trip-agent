import { createMcpHandler } from "mcp-handler";
import { registerTripTools } from "@/lib/agent/mcp";
import { clientIp, limit } from "@/lib/ratelimit";

export const runtime = "nodejs";

const handler = createMcpHandler(registerTripTools, {
  serverInfo: { name: "en-trip-tools", version: "1.0.0" },
});

async function guarded(req: Request) {
  if (!(await limit("chat", clientIp(req))).success)
    return Response.json({ error: "rate_limited" }, { status: 429 });
  return handler(req);
}

export { guarded as GET, guarded as POST, guarded as DELETE };
