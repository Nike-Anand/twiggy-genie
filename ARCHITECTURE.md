# Architecture

## System Overview

```mermaid
flowchart LR
  User["Student Web UI (/student, /genie)"] -->|Session Cookie| API["Next.js App Router (/api/*)"]
  Ext["External MCP Client (Inspector / Cursor)"] -->|Bearer Token| MCP["Stateless MCP Server (/mcp)"]
  API -->|/api/genie/chat| Agent["Genie Agent (Vercel AI SDK)"]
  Agent -->|Streamable HTTP + Bearer| MCP
  Agent -->|Confirm Gate| Confirm["/api/genie/confirm"]
  Confirm -->|place_order| MCP
  API --> Domain["lib/domain (policy, eta, search, cart, confirmation, order)"]
  MCP --> Domain
  Domain --> DB["Neon Postgres (Drizzle ORM)"]
  Agent -->|Primary: Groq / Fallback: Gemini| LLM["LLM Providers"]
```

## Core Layers

1. **Auth & Isolation (`lib/auth/`)**
   - Passwords hashed with `bcryptjs` (cost 10).
   - Bearer tokens are 32-byte random hex strings; only SHA-256 hashes with expiry are stored in `tokens`.
   - Every query and mutation is scoped by the authenticated `user_id`—no endpoint or tool accepts a `user_id` from request input.

2. **Domain & Policy Engine (`lib/domain/`)**
   - **Policy (`policy.ts`)**: Pure `checkDish` enforces the diet matrix (`veg`, `jain`, `eggetarian`, `nonveg`), normalizes allergens to the 7 dataset tokens (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`), maps `nuts` to both `peanut` and `tree_nut`, and flags unverifiable name-based exclusions (e.g. `fish`). `isRestaurantOpen` evaluates IST (`Asia/Kolkata`) hours including midnight-crossing windows.
   - **Search & ETA (`search.ts`, `eta.ts`)**: Filters by city, policy, price, rating, spice, and Haversine ETA (`max(prep_minutes) + distance / 25 km/h`), never returning restaurant descriptions, with controlled near-miss relaxation (`max_price`, `max_eta`, `min_rating` only).
   - **Cart & Orders (`cart.ts`, `order.ts`)**: Single-restaurant cart per user with version bumps and additive-only `extra_allergens`. Order status (`PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`) is computed deterministically from `placed_at` on read.

3. **Transactional Confirmation Flow (`lib/domain/confirmation.ts`)**
   - `preview_order` re-validates policy, opening hours, and budget, voids any prior unused confirmation, and issues a 5-minute `confirmation_id` bound to `cart_version` and `cart_hash`, returning a Safety Receipt.
   - `place_order` runs inside a single Postgres transaction, re-checks everything, enforces `HIGH_VALUE_ACK_REQUIRED` above ₹2,000, and atomically claims `used_at` (`WHERE used_at IS NULL AND expires_at > now`).

4. **MCP Server & Approval Gate (`lib/mcp/`, `lib/genie/`)**
   - `/mcp` is a stateless Streamable HTTP MCP server exposing the 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) and logging every call to `audit_log`.
   - **Genie's approval gate**: The LLM is never given `place_order`—only `checkout` (`preview_order`). `pending_checkout` is persisted in Postgres (`genie_sessions`) so serverless instances share state. Placement only occurs via `POST /api/genie/confirm` or a deterministic whole-message `classifyYes` match when `cart_version` is unchanged.

## Key Trade-offs

- **Stateless MCP with JSON responses**: Avoids long-lived SSE streams on serverless functions; `GET` and `DELETE` on `/mcp` return `405`.
- **Computed order status on read**: Eliminates background cron/worker infrastructure while keeping status transitions deterministic.
- **DB-backed `genie_sessions`**: Prevents lost `pending_checkout` state across serverless cold starts/instances.
- **In-memory rate limiting on `/api/eval/token`**: Best-effort per-instance sliding window (120 req/min) to avoid external Redis overhead.
