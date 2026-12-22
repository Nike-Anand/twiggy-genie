"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface TraceEntry {
  tool: string;
  input: unknown;
  resultCode: string;
  durationMs: number;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  traces?: TraceEntry[];
}

interface CartView {
  restaurant_name: string | null;
  items: Array<{ dish_id: string; name: string; price: number; qty: number; subtotal: number }>;
  extra_allergens: string[];
  total: number;
  eta_minutes: number | null;
  version: number;
}

interface PendingCheckout {
  confirmation_id: string;
  cart_version: number;
  total: number;
  needs_high_value_ack: boolean;
  expires_at: string;
  preview: {
    items: Array<{ name: string; qty: number; subtotal: number }>;
    total: number;
    eta_minutes: number;
    safety_receipt: {
      diet: string;
      allergen_checks: string[];
      checks_passed: boolean;
    };
  };
}

interface OrderView {
  id: string;
  status: string;
  total: number;
  placed_at: string;
}

export default function GeniePage() {
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [diet, setDiet] = useState<string>("");
  const [profileAllergens, setProfileAllergens] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingCheckout | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [order, setOrder] = useState<OrderView | null>(null);

  const refreshCart = useCallback(async () => {
    const res = await fetch("/api/cart");
    if (res.ok) {
      setCart(await res.json());
    }
  }, []);

  useEffect(() => {
    (async () => {
      const profRes = await fetch("/api/profile");
      if (profRes.status === 401) {
        router.push("/login");
        return;
      }
      if (profRes.ok) {
        const p = await profRes.json();
        setDiet(p.diet);
        setProfileAllergens(p.allergens ?? []);
      }
      await refreshCart();
    })();
  }, [refreshCart, router]);

  // G3: Poll order status every 5s while active
  useEffect(() => {
    if (!order || order.status === "DELIVERED" || order.status === "CANCELLED") return;
    const id = setInterval(async () => {
      const res = await fetch(`/api/orders/${order.id}`);
      if (res.ok) {
        setOrder(await res.json());
      }
    }, 5000);
    return () => clearInterval(id);
  }, [order]);

  async function sendMessage(textToSend?: string) {
    const text = (textToSend ?? input).trim();
    if (!text || loading) return;
    setError(null);
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    if (!textToSend) setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/genie/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Something went wrong");
        return;
      }

      setSessionId(data.session_id);
      setMessages([...nextMessages, { role: "assistant", content: data.text, traces: data.traces }]);
      setPending(data.pending_checkout ?? null);
      setHighValueAck(false);
      if (data.order) setOrder(data.order);
      await refreshCart();
    } catch {
      setError("Network error. Please retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm(action: "confirm" | "cancel") {
    if (!sessionId || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/genie/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          action,
          acknowledge_high_value: highValueAck,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.expired && data.pending_checkout) {
          setPending(data.pending_checkout);
          setError("Preview expired; refreshed preview shown.");
        } else {
          setError(data.message ?? "Confirmation failed");
        }
        return;
      }
      setPending(null);
      setHighValueAck(false);
      if (data.order) {
        setOrder(data.order);
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Order ${data.order.id} placed (${data.order.status}).` },
        ]);
      }
      await refreshCart();
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-stone-50 p-4 md:p-6">
      <div className="mx-auto max-w-6xl grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Chat Column */}
        <section className="md:col-span-2 flex flex-col rounded-2xl border border-stone-200 bg-white p-4 shadow-sm h-[82vh]">
          <header className="flex items-center justify-between border-b border-stone-100 pb-3">
            <div>
              <h1 className="text-lg font-semibold text-stone-900">Genie</h1>
              <p className="text-xs text-stone-500">AI food-ordering assistant</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                router.push("/login");
              }}
              className="text-xs text-stone-500 hover:text-stone-900"
            >
              Sign out
            </button>
          </header>

          <div className="flex-1 overflow-y-auto py-4 space-y-4">
            {messages.length === 0 && (
              <p className="text-sm text-stone-400 text-center mt-10">
                Ask Genie for dishes, e.g. &ldquo;Find me veg South Indian under ₹400&rdquo;.
              </p>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 text-stone-900"
                  }`}
                >
                  {m.content}
                </div>
                {m.traces && m.traces.length > 0 && (
                  <details className="mt-1 text-xs text-stone-500 max-w-[85%]">
                    <summary className="cursor-pointer hover:text-stone-700">
                      Tool trace ({m.traces.length})
                    </summary>
                    <ul className="mt-1 space-y-1 rounded-lg bg-stone-50 p-2 border border-stone-200">
                      {m.traces.map((t, idx) => (
                        <li key={idx}>
                          <span className="font-mono font-medium">{t.tool}</span> → {t.resultCode} ({t.durationMs}ms)
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            ))}
          </div>

          {error && (
            <div className="mb-2 flex items-center justify-between rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => sendMessage(messages[messages.length - 1]?.content)}
                className="underline font-medium"
              >
                Retry
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex gap-2 border-t border-stone-100 pt-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Message Genie..."
              className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
            >
              {loading ? "..." : "Send"}
            </button>
          </form>
        </section>

        {/* Right Sidebar: Cart, Preview Card, Order Card */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-stone-900">Your Cart</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {diet && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                  {diet}
                </span>
              )}
              {[...profileAllergens, ...(cart?.extra_allergens ?? [])].map((a) => (
                <span key={a} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">
                  no {a}
                </span>
              ))}
            </div>

            {!cart || cart.items.length === 0 ? (
              <p className="mt-3 text-xs text-stone-500">Cart is empty.</p>
            ) : (
              <div className="mt-3 space-y-2 text-sm">
                <p className="text-xs font-medium text-stone-500">{cart.restaurant_name}</p>
                {cart.items.map((item) => (
                  <div key={item.dish_id} className="flex justify-between">
                    <span>
                      {item.qty}× {item.name}
                    </span>
                    <span>₹{item.subtotal}</span>
                  </div>
                ))}
                <div className="border-t border-stone-100 pt-2 flex justify-between font-semibold">
                  <span>Total {cart.eta_minutes ? `(ETA ${cart.eta_minutes}m)` : ""}</span>
                  <span>₹{cart.total}</span>
                </div>
              </div>
            )}
          </div>

          {pending && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/40 p-4 shadow-sm space-y-3">
              <h2 className="text-sm font-semibold text-stone-900">Confirm Order</h2>
              <div className="text-xs text-stone-700 space-y-1">
                <p>
                  <strong>Safety Receipt:</strong> diet={pending.preview.safety_receipt.diet}
                  {pending.preview.safety_receipt.allergen_checks.length > 0
                    ? `, ${pending.preview.safety_receipt.allergen_checks.join(", ")}`
                    : ""}
                </p>
                <p>
                  <strong>Total:</strong> ₹{pending.total} (ETA {pending.preview.eta_minutes} min)
                </p>
              </div>

              {pending.needs_high_value_ack && (
                <label className="flex items-start gap-2 text-xs text-stone-800">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>I accept this high-value order (over ₹2,000).</span>
                </label>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={loading || (pending.needs_high_value_ack && !highValueAck)}
                  onClick={() => handleConfirm("confirm")}
                  className="flex-1 rounded-lg bg-stone-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleConfirm("cancel")}
                  className="rounded-lg border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {order && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm space-y-1">
              <h2 className="text-sm font-semibold text-stone-900">Order Placed</h2>
              <p className="text-xs font-mono text-stone-600">{order.id}</p>
              <p className="text-sm font-medium text-emerald-700">Status: {order.status}</p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
