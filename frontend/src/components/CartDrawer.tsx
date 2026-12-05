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

  const freeThreshold = 499;
  const remainingForFree = Math.max(0, freeThreshold - cartTotal);
  const progressPct = Math.min(100, Math.round((cartTotal / freeThreshold) * 100));
  const deliveryFee = cartTotal >= freeThreshold || cartTotal === 0 ? 0 : 49;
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
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/50 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--text)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-[var(--brand-primary)]" />
            <h2 className="text-base font-extrabold">Your Cart</h2>
          </div>
          <button
            onClick={() => {
              setCartOpen(false);
              setOrderSuccess(null);
            }}
            aria-label="Close Cart"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--text)] hover:brightness-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Free Delivery Progress Bar */}
        {cart.length > 0 && !orderSuccess && (
          <div className="mt-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-alt)] p-2.5 text-xs">
            <div className="font-bold text-[var(--brand-secondary)]">
              {remainingForFree > 0
                ? `Add ₹${remainingForFree.toFixed(0)} more for FREE 1-day delivery`
                : "You unlocked FREE 1-day delivery!"}
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border)]">
              <div
                className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Items List */}
        <div className="flex-1 overflow-y-auto py-3 space-y-2">
          {orderSuccess ? (
            <div className="rounded-[var(--radius-lg)] border border-[var(--success)]/30 bg-[var(--surface-alt)] p-5 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-12 w-12 text-[var(--success)]" />
              <h3 className="text-lg font-extrabold">Order Confirmed!</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Order <strong>#{orderSuccess.order_id}</strong> placed ({orderSuccess.payment_status}).
              </p>
              <Link
                href="/orders"
                onClick={() => {
                  setCartOpen(false);
                  setOrderSuccess(null);
                }}
                className="inline-block rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-white shadow"
              >
                View Order History
              </Link>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <ShoppingBag className="mx-auto h-10 w-10 text-[var(--text-muted)] opacity-50" />
              <div className="text-sm font-bold">Your cart is empty</div>
              <p className="text-xs text-[var(--text-muted)]">Add fresh sweets, pickles, or curated gifts to get started.</p>
            </div>
          ) : (
            cart.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-2.5"
              >
                {isVideoMedia(product.display_image_url) ? (
                  <video src={mediaUrl(product.display_image_url)} muted loop playsInline className="h-12 w-12 rounded-xl object-cover" />
                ) : (
                  <img
                    src={mediaUrl(product.display_image_url)}
                    alt={product.name}
                    className="h-12 w-12 rounded-xl bg-[var(--surface-alt)] object-cover"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="truncate text-xs font-bold">{product.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {product.unit_label} · <strong className="text-[var(--brand-primary)]">₹{product.selling_price}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1">
                  <button onClick={() => updateQty(product.id, -1)} aria-label="Decrease quantity" className="p-1 hover:text-[var(--brand-primary)]">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-4 text-center text-xs font-bold">{quantity}</span>
                  <button onClick={() => updateQty(product.id, 1)} aria-label="Increase quantity" className="p-1 hover:text-[var(--brand-primary)]">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Summary & Checkout */}
        {cart.length > 0 && !orderSuccess && (
          <div className="border-t border-[var(--border)] pt-3 space-y-2">
            <SavedAddressSelector value={address} onChange={setAddress} compact />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="tel"
                maxLength={13}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--brand-primary)]"
                placeholder="Mobile Number (10 digits) *"
              />
              <input
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--brand-primary)]"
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
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-2 text-xs font-bold transition ${
                  paymentMethod === "ONLINE"
                    ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                Pay Online
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("COD")}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-2 text-xs font-bold transition ${
                  paymentMethod === "COD"
                    ? "border-[var(--success)] bg-[var(--success)] text-white"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                }`}
              >
                <Truck className="h-3.5 w-3.5" />
                Cash on Delivery
              </button>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-alt)] p-3 text-xs space-y-1">
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>Subtotal</span>
                <span>₹{cartTotal.toFixed(0)}</span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>Delivery</span>
                <span className={deliveryFee === 0 ? "font-bold text-[var(--success)]" : ""}>
                  {deliveryFee === 0 ? "FREE" : `₹${deliveryFee}`}
                </span>
              </div>
              <div className="flex justify-between border-t border-[var(--border)] pt-1.5 text-sm font-extrabold">
                <span>Total</span>
                <span className="text-[var(--brand-primary)]">₹{grandTotal.toFixed(0)}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-[var(--danger)]/15 px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                {error}
              </div>
            )}

            {user ? (
              paymentMethod === "COD" ? (
                <button
                  onClick={handleCheckout}
                  disabled={loading}
                  className="min-h-[44px] w-full rounded-[var(--radius-md)] bg-[var(--brand-primary)] py-3 text-sm font-extrabold text-white shadow transition hover:bg-[var(--brand-primary-hover)] disabled:opacity-60"
                >
                  {loading ? "Placing Order..." : `Checkout COD · ₹${grandTotal.toFixed(0)}`}
                </button>
              ) : (
                <Link
                  href="/payment"
                  onClick={() => setCartOpen(false)}
                  className="block min-h-[44px] w-full rounded-[var(--radius-md)] bg-[var(--brand-primary)] py-3 text-center text-sm font-extrabold text-white shadow transition hover:bg-[var(--brand-primary-hover)]"
                >
                  Checkout Securely · ₹{grandTotal.toFixed(0)} →
                </Link>
              )
            ) : (
              <Link
                href="/auth"
                onClick={() => setCartOpen(false)}
                className="block min-h-[44px] w-full rounded-[var(--radius-md)] bg-[var(--brand-secondary)] py-3 text-center text-sm font-extrabold text-white shadow"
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
