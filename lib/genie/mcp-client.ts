import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { tool } from "ai";
import { z } from "zod";
import type { PreviewOrderResult } from "@/lib/domain/confirmation";
import type { OrderView } from "@/lib/domain/order";

export interface ToolTraceEntry {
  tool: string;
  input: unknown;
  resultCode: string;
  durationMs: number;
}

export async function createGenieMcpClient(token: string, baseUrl: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  const client = new Client({ name: "twiggy-genie-agent", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

export async function callPlaceOrderViaMcp(
  client: Client,
  confirmationId: string,
  acknowledgeHighValue: boolean,
): Promise<{ ok: true; order: OrderView } | { ok: false; code: string; message: string }> {
  const res = await client.callTool({
    name: "place_order",
    arguments: {
      confirmation_id: confirmationId,
      acknowledge_high_value: acknowledgeHighValue,
    },
  });

  if (res.isError) {
    const err = (res.structuredContent ?? {}) as { code?: string; message?: string };
    return {
      ok: false,
      code: err.code ?? "ERROR",
      message: err.message ?? "Order placement failed",
    };
  }

  return { ok: true, order: res.structuredContent as unknown as OrderView };
}

export function buildGenieModelTools(
  client: Client,
  opts: {
    sessionAllergens: string[];
    traces: ToolTraceEntry[];
    onPreview: (preview: PreviewOrderResult, cartVersion: number) => Promise<void>;
    onCartMutated: () => Promise<void>;
  },
) {
  const callMcp = async (mcpName: string, args: Record<string, unknown>) => {
    const start = Date.now();
    const res = await client.callTool({ name: mcpName, arguments: args });
    const durationMs = Date.now() - start;
    const sc = (res.structuredContent ?? {}) as Record<string, unknown>;
    opts.traces.push({
      tool: mcpName,
      input: args,
      resultCode: res.isError ? String(sc.code ?? "ERROR") : "OK",
      durationMs,
    });
    if (res.isError) {
      return { error: true, code: sc.code, message: sc.message };
    }
    return sc;
  };

  return {
    search_restaurants: tool({
      description: "Search eligible dishes and restaurants in the user's city.",
      inputSchema: z.object({
        cuisine: z.string().optional(),
        veg: z.boolean().optional(),
        max_price: z.number().int().positive().optional(),
        min_rating: z.number().min(0).max(5).optional(),
        max_eta: z.number().int().positive().optional(),
        spice: z.number().int().min(0).max(5).optional(),
        q: z.string().optional(),
        avoid_allergens: z.array(z.string()).optional(),
        open_only: z.boolean().optional(),
      }),
      execute: async (args) => {
        const merged = Array.from(
          new Set([...(args.avoid_allergens ?? []), ...opts.sessionAllergens]),
        );
        const res = await callMcp("search_restaurants", {
          ...args,
          ...(merged.length > 0 ? { avoid_allergens: merged } : {}),
        });
        if (Array.isArray(res.results) && res.results.length > 15) {
          return { ...res, results: res.results.slice(0, 15), total_matches: res.results.length };
        }
        return res;
      },
    }),

    get_menu: tool({
      description: "Get a restaurant's menu with policy eligibility.",
      inputSchema: z.object({
        restaurant_id: z.string().min(1),
      }),
      execute: async (args) => callMcp("get_menu", args),
    }),

    add_to_cart: tool({
      description: "Add a dish to the user's cart.",
      inputSchema: z.object({
        dish_id: z.string().min(1),
        qty: z.number().int().positive(),
        replace_cart: z.boolean().optional(),
      }),
      execute: async (args) => {
        const res = await callMcp("add_to_cart", args);
        if (!("error" in res)) {
          await opts.onCartMutated();
        }
        return res;
      },
    }),

    view_cart: tool({
      description: "View the current user's cart.",
      inputSchema: z.object({}),
      execute: async () => callMcp("view_cart", {}),
    }),

    checkout: tool({
      description:
        "Preview the order and generate a confirmation card for the user to approve. Never places the order.",
      inputSchema: z.object({
        budget: z.number().int().positive().optional(),
      }),
      execute: async (args) => {
        const preview = await callMcp("preview_order", args);
        if (!("error" in preview)) {
          const cart = await callMcp("view_cart", {});
          const cartVersion = typeof cart.version === "number" ? cart.version : 1;
          await opts.onPreview(preview as unknown as PreviewOrderResult, cartVersion);
        }
        return preview;
      },
    }),

    track_order: tool({
      description: "Track an existing order.",
      inputSchema: z.object({
        order_id: z.string().min(1),
      }),
      execute: async (args) => callMcp("track_order", args),
    }),

    cancel_order: tool({
      description: "Cancel an order in PLACED or ACCEPTED status.",
      inputSchema: z.object({
        order_id: z.string().min(1),
      }),
      execute: async (args) => callMcp("cancel_order", args),
    }),
  };
}
