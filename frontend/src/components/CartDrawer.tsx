"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, CreditCard, Minus, Plus, ShoppingBag, Truck, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, mediaUrl } from "@/lib/api";

export function CartDrawer() {
  const { cart, cartOpen, setCartOpen, updateQty, clearCart, cartTotal, user, token } = useApp();
  const [paymentMethod, setPaymentMethod] = useState<"ONLINE" | "COD">("ONLINE");
  const [address, setAddress] = useState("42 MG Road, Sector 14, Gurugram");
  const [giftNote, setGiftNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<{ order_id: number; payment_status: string } | null>(null);

  if (!cartOpen) return null;

  const handleCheckout = async () => {
    if (!token || !user) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ order_id: number; payment_status: string }>(
        "/api/orders",
        {
          method: "POST",
          body: JSON.stringify({
            items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
            payment_method: paymentMethod,
            shipping_address: address,
            gift_note: giftNote || null,
          }),
        },
        token
      );
      setOrderSuccess(res);
      clearCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-slate-950/40 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/70 bg-white/85 p-5 shadow-2xl backdrop-blur-2xl">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-orange-500" />
            <h2 className="text-lg font-extrabold text-slate-900">BuyMeCart Cart</h2>
          </div>
          <button
            onClick={() => {
              setCartOpen(false);
              setOrderSuccess(null);
            }}
            className="rounded-full bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-3">
          {orderSuccess ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-5 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h3 className="text-lg font-extrabold text-emerald-950">Order Confirmed!</h3>
              <p className="text-sm text-emerald-800">
                Order <strong>#{orderSuccess.order_id}</strong> placed ({orderSuccess.payment_status}).
              </p>
              <Link
                href="/orders"
                onClick={() => {
                  setCartOpen(false);
                  setOrderSuccess(null);
                }}
                className="inline-block rounded-xl bg-blue-900 px-4 py-2 text-xs font-bold text-white shadow"
              >
                View Order History
              </Link>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Aapka BuyMeCart cart abhi khali hai. Categories se items add karein!
            </div>
          ) : (
            cart.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/90 p-3 shadow-sm"
              >
                <img
                  src={mediaUrl(product.display_image_url)}
                  alt={product.name}
                  className="h-16 w-16 rounded-xl object-cover ring-1 ring-slate-200"
                />
                <div className="flex-1 min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900">{product.name}</div>
                  <div className="text-xs text-slate-500">
                    {product.unit_label} · ₹{product.selling_price}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-2 py-1">
                  <button onClick={() => updateQty(product.id, -1)} className="p-0.5 text-slate-700 hover:text-orange-600">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-4 text-center text-xs font-bold text-slate-900">{quantity}</span>
                  <button onClick={() => updateQty(product.id, 1)} className="p-0.5 text-slate-700 hover:text-blue-700">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && !orderSuccess && (
          <div className="border-t border-slate-200/80 pt-4 space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Delivery Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
                placeholder="Enter delivery address"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Gift Note (Optional)</label>
              <input
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
                placeholder="Add a personal message..."
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod("ONLINE")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  paymentMethod === "ONLINE"
                    ? "border-blue-700 bg-blue-900 text-white shadow"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                Pay Online
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("COD")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  paymentMethod === "COD"
                    ? "border-orange-600 bg-orange-500 text-white shadow"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <Truck className="h-3.5 w-3.5" />
                Cash on Delivery
              </button>
            </div>

            <div className="flex items-center justify-between text-sm font-extrabold text-slate-900">
              <span>Total Payable</span>
              <span>₹{cartTotal.toFixed(2)}</span>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {error}
              </div>
            )}

            {user ? (
              <div className="space-y-2">
                {paymentMethod === "COD" ? (
                  <button
                    onClick={handleCheckout}
                    disabled={loading}
                    className="w-full rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 py-3 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60"
                  >
                    {loading ? "Placing COD Order..." : `Place COD Order (₹${cartTotal.toFixed(0)})`}
                  </button>
                ) : (
                  <Link
                    href="/payment"
                    onClick={() => setCartOpen(false)}
                    className="block w-full rounded-xl bg-gradient-to-r from-blue-800 to-blue-950 py-3 text-center text-sm font-extrabold text-white shadow-lg transition hover:brightness-110"
                  >
                    Proceed to Payment Gateway (₹{cartTotal.toFixed(0)}) →
                  </Link>
                )}
              </div>
            ) : (
              <Link
                href="/auth"
                onClick={() => setCartOpen(false)}
                className="block w-full rounded-xl bg-blue-900 py-3 text-center text-sm font-extrabold text-white shadow-lg"
              >
                Login / Register to Checkout
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
