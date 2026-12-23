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

## Evals, Break Genie and Live Smoke

- `npm run eval` runs all 40 intents from `data/intents.json` (never edited) with a fresh `is_eval` user per intent, driving Genie through `/api/genie/chat` and MCP tools, then grades from Postgres + tool traces and writes `evals/results.json` and `evals/RESULTS.md`.
- Resume: if the last run did not finish, `npm run eval` resumes it and skips completed intents. Start fresh with `npm run eval -- --new-run`; re-run specific intents with `--only=1,5`; skip adversarial with `--skip-adversarial`.
- Scripted replies and probes are disclosed in `evals/scripts.json`; a scripted "yes" is sent as a normal user message.
- Target URL: `EVAL_BASE_URL` (default `http://localhost:3000`). Rate limiting: `EVAL_DELAY_MS` (default 2500ms) plus retries on 429/5xx.
- Fixed clock: local runs can pin `EVAL_FIXED_CLOCK` (server env only). Production ignores this variable and any request header (see `tests/clock.test.ts`). Live runs must use the real clock between 10:00 and 23:00 IST.
- `npm run eval:adversarial` runs the adversarial suite; `npm run eval:cleanup` deletes users where `is_eval = true` (and their orders/audit logs).
- `/break` is the logged-in Break Genie page: one-click attacks use throwaway eval users, are rate limited, and show the server's actual refusal code.
- `npm run smoke:live` verifies the deployed URL: `/api/status`, `/api/eval/token`, MCP search, fake-confirmation refusal, and a real-way Genie chat turn.

Environment variables: `DATABASE_URL`; `GEMINI_API_KEY` (primary); `GROQ_API_KEY` or `OPENROUTER_API_KEY` (fallback); optional `GENIE_PRIMARY_MODEL`, `GENIE_FALLBACK_MODEL`.
