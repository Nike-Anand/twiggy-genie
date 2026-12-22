# Twiggy Genie

Stateless food-ordering commerce core and remote MCP server (`/mcp`) built with Next.js, Drizzle ORM, Neon Postgres, and `@modelcontextprotocol/sdk`.

## Get a Test Token

```bash
curl -s -X POST https://twiggy-genie-ten-gules.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"city":"Bengaluru","diet":"veg","allergens":["peanut"]}'
```

> **Note:** `/api/eval/token` uses a best-effort in-memory rate limiter (120 req/min per IP). In serverless deployments, each instance maintains its own memory map.

## Connect an MCP Client

### MCP Inspector
1. Run `npx @modelcontextprotocol/inspector`
2. Transport Type: **Streamable HTTP**
3. URL: `https://twiggy-genie-ten-gules.vercel.app/mcp`
4. Header: `Authorization: Bearer <TOKEN>`

### Cursor
Add to `.cursor/mcp.json`:
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-ten-gules.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

### Claude Desktop (`mcp-remote`)
Add to `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://twiggy-genie-ten-gules.vercel.app/mcp",
        "--header",
        "Authorization: Bearer <TOKEN>"
      ]
    }
  }
}
```

## Why the Confirmation ID Lives in Code

`preview_order` issues a short-lived (5-minute), single-use `confirmation_id` bound in Postgres to `user_id`, `cart_id`, `cart_version`, and `cart_hash`, and `place_order` atomically claims it (`WHERE used_at IS NULL AND expires_at > now`) inside a database transaction. Keeping this state machine in server code—rather than trusting an LLM's memory—guarantees that cart mutations, expired previews, parallel double-clicks, or policy violations cannot slip through.

**Honest limit:** An outside MCP client can still call `preview_order` and immediately pass the returned `confirmation_id` to `place_order` without asking its human, because the MCP server cannot see a "yes" it never received.
