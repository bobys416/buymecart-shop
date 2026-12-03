"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CreditCard, Minus, Plus, ShoppingBag, Truck, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, isVideoMedia, mediaUrl } from "@/lib/api";
import { SavedAddressSelector } from "@/components/SavedAddressSelector";
import { CaptchaBox } from "@/components/CaptchaBox";

export function CartDrawer() {
  const { cart, cartOpen, setCartOpen, updateQty, clearCart, cartTotal, user, token } = useApp();
  const [paymentMethod, setPaymentMethod] = useState<"ONLINE" | "COD">("ONLINE");
  const [address, setAddress] = useState("Golghar Main Road, Gorakhpur, UP 273001");
  const [contactPhone, setContactPhone] = useState("");
  const [giftNote, setGiftNote] = useState("");
  const [capToken, setCapToken] = useState("");
  const [capAnswer, setCapAnswer] = useState("");
  const [capRefresh, setCapRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<{ order_id: number; payment_status: string } | null>(null);

  useEffect(() => {
    if (user?.phone && !contactPhone) setContactPhone(user.phone);
  }, [user, contactPhone]);

  if (!cartOpen) return null;

  const deliveryFee = cartTotal >= 499 || cartTotal === 0 ? 0 : 49;
  const grandTotal = cartTotal + deliveryFee;

  const handleCheckout = async () => {
    if (!token || !user) return;
    setError(null);
    const cleanPhone = contactPhone.replace(/\D/g, "").slice(-10);
    if (!/^\d{10}$/.test(cleanPhone)) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (address.trim().length < 8) {
      setError("Please enter a complete delivery address.");
      return;
    }
    if (!capAnswer.trim()) {
      setError("Please enter the security CAPTCHA code.");
      return;
    }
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
            contact_phone: cleanPhone,
            gift_note: giftNote || null,
            captcha_token: capToken,
            captcha_answer: capAnswer,
          }),
        },
        token
      );
      setOrderSuccess(res);
      clearCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
      setCapRefresh((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-slate-950/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-orange-400/25 bg-[#0b1b36] p-4 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/15 pb-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-extrabold text-white">Your Cart</h2>
          </div>
          <button
            onClick={() => {
              setCartOpen(false);
              setOrderSuccess(null);
            }}
            className="rounded-full bg-white/10 p-1.5 text-blue-100 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Items List (Compact — no dead space) */}
        <div className="flex-1 overflow-y-auto py-3 space-y-2">
          {orderSuccess ? (
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/15 p-5 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
              <h3 className="text-lg font-extrabold text-white">Order Confirmed!</h3>
              <p className="text-xs text-emerald-200">
                Order <strong>#{orderSuccess.order_id}</strong> placed ({orderSuccess.payment_status}).
              </p>
              <Link
                href="/orders"
                onClick={() => {
                  setCartOpen(false);
                  setOrderSuccess(null);
                }}
                className="inline-block rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow"
              >
                View Order History
              </Link>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <ShoppingBag className="mx-auto h-10 w-10 text-blue-200/40" />
              <div className="text-sm font-bold text-white">Your cart is empty</div>
              <p className="text-xs text-blue-200/75">Add fresh sweets, pickles, or curated gifts to get started.</p>
            </div>
          ) : (
            cart.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 p-2.5"
              >
                {isVideoMedia(product.display_image_url) ? (
                  <video src={mediaUrl(product.display_image_url)} muted loop playsInline className="h-12 w-12 rounded-xl object-cover" />
                ) : (
                  <img
                    src={mediaUrl(product.display_image_url)}
                    alt={product.name}
                    className="h-12 w-12 rounded-xl object-cover bg-white/10"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="truncate text-xs font-bold text-white">{product.name}</div>
                  <div className="text-[11px] text-blue-200">
                    {product.unit_label} · <strong className="text-orange-300">₹{product.selling_price}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl bg-[#071329] px-2 py-1">
                  <button onClick={() => updateQty(product.id, -1)} className="p-0.5 text-blue-100 hover:text-orange-400">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-4 text-center text-xs font-bold text-white">{quantity}</span>
                  <button onClick={() => updateQty(product.id, 1)} className="p-0.5 text-blue-100 hover:text-orange-400">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Instant Summary & Checkout (Always Visible Without Scrolling) */}
        {cart.length > 0 && !orderSuccess && (
          <div className="border-t border-white/15 pt-3 space-y-2">
            <SavedAddressSelector value={address} onChange={setAddress} compact />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="tel"
                maxLength={13}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder-blue-200/60 outline-none focus:border-orange-400"
                placeholder="Mobile Number (10 digits) *"
              />
              <input
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder-blue-200/60 outline-none focus:border-orange-400"
                placeholder="Gift note (optional)"
              />
            </div>
            {paymentMethod === "COD" && (
              <CaptchaBox refreshSignal={capRefresh} onChange={(t, a) => { setCapToken(t); setCapAnswer(a); }} />
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod("ONLINE")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  paymentMethod === "ONLINE"
                    ? "border-orange-400 bg-orange-500 text-white shadow"
                    : "border-white/15 bg-white/10 text-blue-100"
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
                    ? "border-emerald-400 bg-emerald-600 text-white shadow"
                    : "border-white/15 bg-white/10 text-blue-100"
                }`}
              >
                <Truck className="h-3.5 w-3.5" />
                Cash on Delivery
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-xs space-y-1">
              <div className="flex justify-between text-blue-200">
                <span>Subtotal</span>
                <span>₹{cartTotal.toFixed(0)}</span>
              </div>
              <div className="flex justify-between text-blue-200">
                <span>Delivery</span>
                <span className={deliveryFee === 0 ? "font-bold text-emerald-400" : ""}>
                  {deliveryFee === 0 ? "FREE" : `₹${deliveryFee}`}
                </span>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-1.5 text-sm font-extrabold text-white">
                <span>Total</span>
                <span className="text-orange-300">₹{grandTotal.toFixed(0)}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-200">
                {error}
              </div>
            )}

            {user ? (
              paymentMethod === "COD" ? (
                <button
                  onClick={handleCheckout}
                  disabled={loading}
                  className="w-full rounded-xl bg-orange-500 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600 hover:shadow-[0_0_24px_rgba(249,115,22,0.5)] disabled:opacity-60"
                >
                  {loading ? "Placing Order..." : `Checkout COD · ₹${grandTotal.toFixed(0)}`}
                </button>
              ) : (
                <Link
                  href="/payment"
                  onClick={() => setCartOpen(false)}
                  className="block w-full rounded-xl bg-orange-500 py-3 text-center text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600 hover:shadow-[0_0_24px_rgba(249,115,22,0.5)]"
                >
                  Checkout Securely · ₹{grandTotal.toFixed(0)} →
                </Link>
              )
            ) : (
              <Link
                href="/auth"
                onClick={() => setCartOpen(false)}
                className="block w-full rounded-xl bg-orange-500 py-3 text-center text-sm font-extrabold text-white shadow-lg"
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
