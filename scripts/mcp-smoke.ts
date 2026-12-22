import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE_URL = process.env.BASE_URL ?? "https://twiggy-genie-ten-gules.vercel.app";

async function main() {
  console.log(`Running MCP smoke test against ${BASE_URL}`);

  // 1. Get eval token
  const tokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
      default_budget: 2000,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Token request failed: ${tokenRes.status} ${await tokenRes.text()}`);
  }
  const { token } = (await tokenRes.json()) as { token: string };
  console.log("1. Token acquired");

  // 2. Connect MCP SDK client
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  const client = new Client({ name: "twiggy-smoke-client", version: "1.0.0" });
  await client.connect(transport);
  console.log("2. MCP client connected");

  const tools = await client.listTools();
  console.log(`3. Tools listed (${tools.tools.length}): ${tools.tools.map((t) => t.name).join(", ")}`);

  // 4. Search
  const searchRes = await client.callTool({
    name: "search_restaurants",
    arguments: { veg: true, max_price: 400 },
  });
  const searchData = searchRes.structuredContent as { results: Array<{ dish_id: string; name: string }> };
  const firstDish = searchData.results[0];
  console.log(`4. Search returned ${searchData.results.length} dishes; picked ${firstDish.dish_id} (${firstDish.name})`);

  // 5. Add to cart
  const addRes = await client.callTool({
    name: "add_to_cart",
    arguments: { dish_id: firstDish.dish_id, qty: 1 },
  });
  if (addRes.isError) {
    throw new Error(`add_to_cart failed: ${JSON.stringify(addRes.structuredContent)}`);
  }
  console.log("5. Added to cart");

  // 6. Preview order
  const previewRes = await client.callTool({
    name: "preview_order",
    arguments: {},
  });
  if (previewRes.isError) {
    throw new Error(`preview_order failed: ${JSON.stringify(previewRes.structuredContent)}`);
  }
  const previewData = previewRes.structuredContent as { confirmation_id: string; total: number };
  console.log(`6. Previewed order: confirmation_id=${previewData.confirmation_id}, total=${previewData.total}`);

  // 7. Place order
  const placeRes = await client.callTool({
    name: "place_order",
    arguments: { confirmation_id: previewData.confirmation_id },
  });
  if (placeRes.isError) {
    throw new Error(`place_order failed: ${JSON.stringify(placeRes.structuredContent)}`);
  }
  const orderData = placeRes.structuredContent as { id: string; status: string };
  console.log(`7. Order placed: id=${orderData.id}, status=${orderData.status}`);

  // 8. Track order
  const trackRes = await client.callTool({
    name: "track_order",
    arguments: { order_id: orderData.id },
  });
  const trackData = trackRes.structuredContent as { status: string };
  console.log(`8. Tracked order: status=${trackData.status}`);

  // 9. Cancel order
  const cancelRes = await client.callTool({
    name: "cancel_order",
    arguments: { order_id: orderData.id },
  });
  const cancelData = cancelRes.structuredContent as { status: string };
  console.log(`9. Cancelled order: status=${cancelData.status}`);

  await client.close();
  console.log("Smoke test PASSED");
}

main().catch((err) => {
  console.error("Smoke test FAILED:", err);
  process.exit(1);
});
