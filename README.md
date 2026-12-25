# Twiggy Genie

**Twiggy Genie** is a safety-enforced food-ordering web application and AI assistant. Every search, cart update, order preview, and placement is validated on the server against the user's diet, allergens, budget, and restaurant opening hours.

Live deployment: **https://twiggy-genie-ten-gules.vercel.app**

## Key Features

- **Server-Side Safety Policy**: Enforces `veg`, `jain`, `eggetarian`, and `nonveg` diets, normalizes allergen synonyms (including mapping `nuts` to both `peanut` and `tree_nut`), and blocks unverifiable name-based exclusions (e.g. `fish`).
- **IST Opening Hours & Haversine ETA**: Evaluates restaurant availability in `Asia/Kolkata` (including midnight-crossing windows like `18:00-02:00`) and computes delivery ETA from dish prep time and distance.
- **Transactional Confirmation Flow**: `preview_order` issues a 5-minute, single-use `confirmation_id` bound to `cart_version` and `cart_hash` with a Safety Receipt. `place_order` atomically claims it in a single Postgres transaction and enforces explicit acknowledgement for orders over ₹2,000.
- **Stateless Remote MCP Server (`/mcp`)**: Built with `@modelcontextprotocol/sdk` over Streamable HTTP with Bearer token authentication and per-call `audit_log` recording.
- **Genie Web Agent (`/genie` & `/student`)**: Powered by the Vercel AI SDK (Groq primary, Gemini fallback) acting as an MCP client of `/mcp` behind a deterministic server-side approval gate—the model never has access to `place_order`.

## Tech Stack

- **Framework**: Next.js 16 (App Router, TypeScript)
- **Database**: Neon Postgres with Drizzle ORM
- **AI & MCP**: Vercel AI SDK (`ai`, `@ai-sdk/openai`, `@ai-sdk/google`), `@modelcontextprotocol/sdk`
- **Validation & Auth**: Zod, `bcryptjs`, SHA-256 hashed Bearer tokens & `httpOnly` session cookies
- **Testing**: Vitest

## Why the Confirmation ID Lives in Code

`preview_order` issues a short-lived (5-minute), single-use `confirmation_id` bound in Postgres to `user_id`, `cart_id`, `cart_version`, and `cart_hash`, and `place_order` atomically claims it (`WHERE used_at IS NULL AND expires_at > now`) inside a database transaction. Keeping this state machine in server code—rather than trusting an LLM's memory—guarantees that cart mutations, expired previews, parallel double-clicks, or policy violations cannot slip through.

**Honest limit:** An outside MCP client can still call `preview_order` and immediately pass the returned `confirmation_id` to `place_order` without asking its human, because the MCP server cannot see a "yes" it never received.

## Demo / Test Login

- **One-click Demo Account** on `/login`: `demo@twiggy.local` (`Diet: Veg`, `Location: Bengaluru Center, Bengaluru`, `Allergens: peanut`, `Budget: ₹1,000`).

## AI Usage Log

- **Coding Assistant**: Used Antigravity (Gemini) for scaffolding, Drizzle schema/migrations, MCP server/client wiring, Vitest test suites, and debugging Vercel/Groq/Neon integration.
- **Runtime LLM**: Genie uses Groq (`openai/gpt-oss-120b`) as primary and Gemini (`gemini-4-hydrogen`) as fallback via the Vercel AI SDK, with per-turn token, latency, and cost logging.

## Further Reading

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system diagram, data model, and design trade-offs.
