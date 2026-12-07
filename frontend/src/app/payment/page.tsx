"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useApp } from "@/context/AppContext";
import { SavedAddressSelector } from "@/components/SavedAddressSelector";

interface GatewayInfo {
  provider: string;
  mode: string;
  upi_vpa: string;
  bank_name?: string;
  account_name?: string;
  account_no?: string;
  ifsc?: string;
  gateway_url?: string;
  key_id?: string;
  razorpay_enabled?: boolean;
}

interface DeliveryQuote {
  serviceable: boolean;
  pincode: string;
  delivery_fee?: number;
  tax_rate?: number;
  delivery_eta?: string;
  message?: string;
  quote_source?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

const POPULAR_BANKS = [
  "HDFC Bank",
  "ICICI Bank",
  "State Bank of India (SBI)",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Punjab National Bank (PNB)",
  "Bank of Baroda",
  "Yes Bank",
  "Canara Bank",
  "Union Bank of India",
];

function detectCardNetwork(digits: string): string {
  if (/^4/.test(digits)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
  if (/^(60|6521|6522|508)/.test(digits)) return "RuPay";
  if (/^3[47]/.test(digits)) return "Amex";
  return "Card";
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function PaymentGatewayPage() {
  const { user, token, cart, cartTotal, clearCart } = useApp();
  const [gw, setGw] = useState<GatewayInfo>({
    provider: "Razorpay / UPI",
    mode: "LIVE",
    upi_vpa: "buymecart@okicici",
  });
  const [method, setMethod] = useState<"UPI" | "CARD" | "NETBANKING">("UPI");
  const [address, setAddress] = useState("Golghar Main Road, Gorakhpur, UP 273001");
  const [deliveryQuote, setDeliveryQuote] = useState<DeliveryQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [contactPhone, setContactPhone] = useState("");
  const [giftNote, setGiftNote] = useState("");

  // UPI state
  const [upiId, setUpiId] = useState("");
  const [upiAppPaid, setUpiAppPaid] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);

  // Card state
  const [cardNum, setCardNum] = useState("");
  const [cardExp, setCardExp] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [cardHolder, setCardHolder] = useState("");

  // NetBanking state
  const [bankName, setBankName] = useState("HDFC Bank");

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  const [receipt, setReceipt] = useState<{ order_id: number; payment_status: string; txn_ref: string } | null>(null);

  useEffect(() => {
    apiFetch<GatewayInfo>("/api/payments/gateway-info").then(setGw).catch(() => {});
  }, []);

  useEffect(() => {
    if (user?.phone && !contactPhone) setContactPhone(user.phone);
    if (user?.name && !cardHolder) setCardHolder(user.name);
  }, [user, contactPhone, cardHolder]);

  useEffect(() => {
    const pin = address.match(/\b\d{6}\b/)?.[0];
    if (!pin) {
      setDeliveryQuote(null);
      return;
    }
    setQuoteLoading(true);
    apiFetch<DeliveryQuote>(`/api/delivery/check?pincode=${pin}`)
      .then(setDeliveryQuote)
      .catch(() => setDeliveryQuote({ serviceable: false, pincode: pin, message: "Could not get a delivery quote" }))
      .finally(() => setQuoteLoading(false));
  }, [address]);

  const deliveryFee = deliveryQuote?.delivery_fee ?? 0;
  const taxAmount = Math.round(cartTotal * (deliveryQuote?.tax_rate ?? 0)) / 100;
  const grandTotal = cartTotal + taxAmount + deliveryFee;

  const upiUri = useMemo(() => {
    const vpa = (gw.upi_vpa || "buymecart@okicici").trim();
    const amt = Math.max(1, grandTotal).toFixed(2);
    return `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent("BuyMeCart")}&am=${amt}&cu=INR&tn=${encodeURIComponent("BuyMeCart Order")}`;
  }, [gw.upi_vpa, grandTotal]);

  const qrImageUrl = useMemo(
    () => `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(upiUri)}`,
    [upiUri]
  );

  const cardDigits = cardNum.replace(/\D/g, "");
  const cardNetwork = detectCardNetwork(cardDigits);
  const hasRazorpay = Boolean(gw.key_id && gw.razorpay_enabled);

  const handleCardNumberChange = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 16);
    const grouped = digits.replace(/(\d{4})(?=\d)/g, "$1 ");
    setCardNum(grouped);
  };

  const handleExpiryChange = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 4);
    if (digits.length >= 3) {
      setCardExp(`${digits.slice(0, 2)}/${digits.slice(2)}`);
    } else {
      setCardExp(digits);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedVpa(true);
      setTimeout(() => setCopiedVpa(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const submitOrderToBackend = async (cleanPhone: string) => {
    if (!token) return;
    const payment_method = "ONLINE";
    return apiFetch<{ order_id: number; payment_status: string; total_amount: number }>(
      "/api/orders",
      {
        method: "POST",
        body: JSON.stringify({
          items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
          payment_method,
          shipping_address: address,
          contact_phone: cleanPhone,
          gift_note: giftNote || null,
        }),
      },
      token
    );
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user || cart.length === 0) return;
    setErr(null);

    const cleanPhone = contactPhone.replace(/\D/g, "").slice(-10);
    if (!/^\d{10}$/.test(cleanPhone)) {
      setErr("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (address.trim().length < 8) {
      setErr("Please enter a complete delivery address.");
      return;
    }
    if (quoteLoading || !deliveryQuote?.serviceable) {
      setErr(deliveryQuote?.message || "Get a serviceable delivery quote before payment.");
      return;
    }

    // If Razorpay Key ID is configured in Admin Settings, launch Razorpay Checkout for online methods
    if (hasRazorpay) {
      setBusy(true);
      try {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) throw new Error("Could not load Razorpay Checkout. Please check your connection.");
        const order = await submitOrderToBackend(cleanPhone);
        if (!order) throw new Error("Unable to create your order");
        const gatewayOrder = await apiFetch<{ key_id: string; gateway_order_id: string; amount: number; currency: string }>(
          "/api/payments/razorpay/order",
          { method: "POST", body: JSON.stringify({ order_id: order.order_id }) },
          token
        );
        const rzp = new window.Razorpay({
          key: gatewayOrder.key_id,
          order_id: gatewayOrder.gateway_order_id,
          amount: gatewayOrder.amount,
          currency: gatewayOrder.currency,
          name: "BuyMeCart",
          description: `Order #${order.order_id} (${cart.length} items, delivery included)`,
          prefill: { name: user.name, email: user.email, contact: cleanPhone },
          theme: { color: "#E8590C" },
          handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
            try {
              const verified = await apiFetch<{ order_id: number; payment_status: string; payment_reference: string }>(
                "/api/payments/razorpay/verify",
                { method: "POST", body: JSON.stringify(response) },
                token
              );
              clearCart();
              setReceipt({ order_id: verified.order_id, payment_status: verified.payment_status, txn_ref: verified.payment_reference });
            } catch (e2) {
              setErr(e2 instanceof Error ? e2.message : "Payment verification failed. Contact support with your gateway receipt.");
            } finally {
              setBusy(false);
            }
          },
          modal: { ondismiss: () => setBusy(false) },
        });
        rzp.open();
      } catch (e2) {
        setErr(e2 instanceof Error ? e2.message : "Unable to start secure payment");
        setBusy(false);
      }
      return;
    }

    // Direct gateway validation when Razorpay Key ID is not configured
    if (method === "UPI" && !upiAppPaid && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upiId.trim())) {
      setErr("Enter your UPI ID (e.g. name@okicici) or tick 'I scanned / paid via UPI App'.");
      return;
    }
    if (method === "CARD") {
      if (cardDigits.length < 13 || cardDigits.length > 16) {
        setErr("Please enter a valid 13–16 digit card number.");
        return;
      }
      const expMatch = cardExp.trim().match(/^(\d{2})\/(\d{2})$/);
      if (!expMatch || Number(expMatch[1]) < 1 || Number(expMatch[1]) > 12) {
        setErr("Please enter a valid expiry date in MM/YY format.");
        return;
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        setErr("Please enter a valid 3 or 4 digit CVV.");
        return;
      }
    }

    setBusy(true);
    try {
      const order = await submitOrderToBackend(cleanPhone);
      if (!order) throw new Error("Unable to create your order");
      clearCart();
      setReceipt({ order_id: order.order_id, payment_status: order.payment_status, txn_ref: "Awaiting admin payment verification" });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Payment failed");
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    "w-full min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--brand-primary)]";

  return (
    <div className="mx-auto max-w-3xl py-4">
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7 text-[var(--text)] shadow-md space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div className="flex items-center gap-3">
            <img src="/buymecart-icon.jpg" alt="BuyMeCart Pay" className="h-11 w-11 rounded-xl border border-[var(--border)] object-cover" />
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[var(--brand-secondary)]">
                BuyMeCart Secure Pay Online
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                {hasRazorpay ? "Razorpay Live Checkout" : gw.provider} ·{" "}
                <span className="font-bold text-[var(--brand-primary)]">{gw.mode} MODE</span>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-700">
            <Lock className="h-3.5 w-3.5" /> 256-bit Encrypted
          </span>
        </div>

        {receipt ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center space-y-3">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h2 className="text-xl font-extrabold text-[var(--text)]">
              {receipt.payment_status === "PAYMENT_PENDING" ? "Order placed — payment pending" : "Order confirmed"}
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              Order <strong className="text-[var(--text)]">#{receipt.order_id}</strong> · Status:{" "}
              <strong className="text-[var(--text)]">{receipt.payment_status}</strong> · Ref:{" "}
              <span className="font-mono text-[var(--text)]">{receipt.txn_ref}</span>
            </p>
            <p className="text-xs text-[var(--brand-primary)] font-semibold">
              {receipt.payment_status === "PAYMENT_PENDING"
                ? "Payment will show as complete only after it is verified. You can track or cancel within 15 minutes from My Orders."
                : "You can cancel within 15 minutes from My Orders."}
            </p>
            <Link
              href="/orders"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-[var(--brand-primary-hover)]"
            >
              Track / Manage Order →
            </Link>
          </div>
        ) : !user ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] p-6 text-center space-y-3">
            <p className="text-sm font-bold">Please sign in to complete your payment.</p>
            <Link
              href="/auth"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Go to Login
            </Link>
          </div>
        ) : cart.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] p-6 text-center space-y-3">
            <p className="text-sm font-bold">Your cart is empty.</p>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Browse Storefront
            </Link>
          </div>
        ) : (
          <form onSubmit={handlePay} className="space-y-5">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Choose Payment Method
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: "UPI" as const, label: "UPI / QR", icon: Smartphone },
                  { id: "CARD" as const, label: "Debit / Credit Card", icon: CreditCard },
                  { id: "NETBANKING" as const, label: "NetBanking", icon: Building2 },
                ].filter((m) => m.id === "UPI" || hasRazorpay).map((m) => {
                  const Icon = m.icon;
                  const active = method === m.id;
                  return (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => {
                        setMethod(m.id);
                        setErr(null);
                      }}
                      className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border px-3 py-3 text-xs font-bold transition ${
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-md"
                          : "border-[var(--border)] bg-[var(--surface-alt)] text-[var(--text)] hover:border-[var(--brand-primary)]"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {method === "UPI" && (
              <div className="grid items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] p-4 sm:grid-cols-3 text-sm">
                <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--border)] bg-white p-3 text-[#2B1B12]">
                  {!qrFailed ? (
                    <img
                      src={qrImageUrl}
                      alt={`UPI QR for ${gw.upi_vpa}`}
                      className="h-32 w-32 rounded-lg object-contain"
                      onError={() => setQrFailed(true)}
                    />
                  ) : (
                    <QrCode className="h-24 w-24 text-[#2B1B12]" />
                  )}
                  <span className="mt-1.5 text-[11px] font-bold">Scan with any UPI App</span>
                </div>
                <div className="sm:col-span-2 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[var(--brand-secondary)]">
                      Merchant UPI VPA: <span className="font-mono text-[var(--brand-primary)]">{gw.upi_vpa}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(gw.upi_vpa)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-bold text-[var(--text)] hover:border-[var(--brand-primary)]"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedVpa ? "Copied" : "Copy VPA"}
                    </button>
                  </div>

                  {!hasRazorpay && (
                    <>
                      <input
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="Enter your UPI ID (e.g. name@okaxis)"
                        className={inputCls}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={upiUri}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--brand-secondary)] px-3.5 py-2 text-xs font-bold text-white hover:opacity-90"
                        >
                          <Smartphone className="h-3.5 w-3.5" />
                          Pay ₹{grandTotal.toFixed(0)} in UPI App
                        </a>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text)]">
                          <input
                            type="checkbox"
                            checked={upiAppPaid}
                            onChange={(e) => setUpiAppPaid(e.target.checked)}
                            className="h-4 w-4 accent-[var(--brand-primary)]"
                          />
                          Paid via QR / UPI App
                        </label>
                      </div>
                    </>
                  )}
                  <div className="text-xs text-[var(--text-muted)]">
                    Supports Google Pay, PhonePe, Paytm, Amazon Pay &amp; BHIM UPI. Payment is confirmed after BuyMeCart verifies receipt.
                    {hasRazorpay && " Razorpay Checkout will open when you click Pay."}
                  </div>
                </div>
              </div>
            )}

            {method === "CARD" && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] p-4 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--brand-secondary)]">
                    Credit / Debit / RuPay Card
                  </span>
                  <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand-primary)] border border-[var(--border)]">
                    {cardNetwork}
                  </span>
                </div>
                {hasRazorpay ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Card details will be securely collected inside Razorpay Checkout (Visa, Mastercard, RuPay, Amex) when you click Pay.
                  </p>
                ) : (
                  <>
                    <input
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      placeholder="Cardholder Name"
                      className={inputCls}
                    />
                    <input
                      value={cardNum}
                      onChange={(e) => handleCardNumberChange(e.target.value)}
                      inputMode="numeric"
                      placeholder="Card Number (e.g. 4242 4242 4242 4242)"
                      className={inputCls}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        value={cardExp}
                        onChange={(e) => handleExpiryChange(e.target.value)}
                        inputMode="numeric"
                        placeholder="MM/YY"
                        maxLength={5}
                        className={inputCls}
                      />
                      <input
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        inputMode="numeric"
                        placeholder="CVV"
                        type="password"
                        maxLength={4}
                        className={inputCls}
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {method === "NETBANKING" && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] p-4 space-y-3 text-sm">
                <label className="block text-xs font-bold text-[var(--brand-secondary)]">
                  Select Your Bank (NetBanking / Bank Transfer)
                </label>
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className={inputCls}
                >
                  {POPULAR_BANKS.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </select>

                {gw.account_no && (
                  <div className="rounded-xl border border-emerald-600/30 bg-emerald-500/10 p-3 text-xs text-[var(--text)] space-y-1">
                    <div className="font-extrabold text-emerald-700">Merchant Bank Transfer Details (NEFT / IMPS)</div>
                    <div>
                      Account Name: <strong>{gw.account_name || "BuyMeCart"}</strong>
                    </div>
                    {gw.bank_name && (
                      <div>
                        Bank: <strong>{gw.bank_name}</strong>
                      </div>
                    )}
                    <div>
                      Account No: <strong className="font-mono">{gw.account_no}</strong>
                    </div>
                    {gw.ifsc && (
                      <div>
                        IFSC: <strong className="font-mono">{gw.ifsc}</strong>
                      </div>
                    )}
                  </div>
                )}

                {gw.gateway_url && (
                  <a
                    href={gw.gateway_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-extrabold text-white shadow hover:bg-[var(--brand-primary-hover)]"
                  >
                    Open Bank Payment Portal <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {hasRazorpay && (
                  <p className="text-xs text-[var(--text-muted)]">
                    Razorpay NetBanking will open for <strong>{bankName}</strong> when you click Pay.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3">
              <SavedAddressSelector value={address} onChange={setAddress} />
              <div className={`rounded-xl px-3 py-2 text-xs font-semibold ${deliveryQuote?.serviceable ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-800"}`}>
                {quoteLoading ? "Getting delivery quote…" : deliveryQuote?.serviceable
                  ? `${deliveryQuote.delivery_eta} · Delivery ₹${deliveryFee.toFixed(2)}${deliveryQuote.quote_source ? ` · ${deliveryQuote.quote_source}` : ""}`
                  : deliveryQuote?.message || "Enter a Gorakhpur PIN code to check delivery"}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  required
                  type="tel"
                  maxLength={13}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Mobile Number (10 digits) *"
                  className={inputCls}
                />
                <input
                  value={giftNote}
                  onChange={(e) => setGiftNote(e.target.value)}
                  placeholder="Gift Note (Optional)"
                  className={inputCls}
                />
              </div>
            </div>

            {err && (
              <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-bold text-[var(--danger)]">
                {err}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <div>
                <div className="text-xs text-[var(--text-muted)]">Items: ₹{cartTotal.toFixed(2)} · Tax: ₹{taxAmount.toFixed(2)} · Delivery: ₹{deliveryFee.toFixed(2)}</div>
                <div className="text-xs text-[var(--text-muted)]">Total payable ({cart.length} items)</div>
                <div className="text-2xl font-extrabold text-[var(--text)]">₹{grandTotal.toFixed(2)}</div>
              </div>
              <button
                type="submit"
                disabled={busy || quoteLoading || !deliveryQuote?.serviceable}
                className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-[var(--brand-primary)] px-6 py-3 text-sm font-extrabold text-white shadow-md hover:bg-[var(--brand-primary-hover)] disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                {busy ? "Processing..." : `Pay ₹${grandTotal.toFixed(0)} via ${method === "NETBANKING" ? "NetBanking" : method}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
