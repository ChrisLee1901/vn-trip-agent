# MCP server

The trip tools are exposed as an MCP server (Streamable HTTP) at `/api/mcp/mcp`. It needs no LLM and works while Kaggle is off.

Tools: `search_places`, `get_weather`, `get_travel`, `convert_currency`, `get_holidays`, `validate_itinerary`. The last one takes an `ItineraryDraft` (ordered `poiId` per day), schedules it and returns the itinerary with violations. Rate limit: its own per-IP limit of 30 requests per 10 minutes (HTTP 429 when exceeded); without Upstash it fails closed on Vercel.

## Claude Desktop / Cursor

Add to `claude_desktop_config.json` (Claude Desktop) or `~/.cursor/mcp.json` (Cursor):

```json
{
  "mcpServers": {
    "en-trip": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://<your-vercel-domain>/api/mcp/mcp"]
    }
  }
}
```

Locally use `http://localhost:3000/api/mcp/mcp` (add `"--allow-http"` to `args`). Restart the client afterwards.
