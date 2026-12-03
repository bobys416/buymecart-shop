"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2, CreditCard, Lock, QrCode, ShieldCheck, Smartphone, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useApp } from "@/context/AppContext";
import { SavedAddressSelector } from "@/components/SavedAddressSelector";
import { CaptchaBox } from "@/components/CaptchaBox";

interface GatewayInfo {
  provider: string;
  mode: string;
  upi_vpa: string;
  bank_name?: string;
  account_name?: string;
  account_no?: string;
  ifsc?: string;
  gateway_url?: string;
}

export default function PaymentGatewayPage() {
  const { user, token, cart, cartTotal, clearCart } = useApp();
  const [gw, setGw] = useState<GatewayInfo>({ provider: "Razorpay / UPI", mode: "TEST", upi_vpa: "buymecart@okicici" });
  const [method, setMethod] = useState<"UPI" | "CARD" | "NETBANKING" | "COD">("UPI");
  const [address, setAddress] = useState("Golghar Main Road, Gorakhpur, UP 273001");
  const [contactPhone, setContactPhone] = useState("");
  const [giftNote, setGiftNote] = useState("");
  const [capToken, setCapToken] = useState("");
  const [capAnswer, setCapAnswer] = useState("");
  const [capRefresh, setCapRefresh] = useState(0);
  const [upiId, setUpiId] = useState("");
  const [cardNum, setCardNum] = useState("");
  const [cardExp, setCardExp] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [bankName, setBankName] = useState("HDFC Bank");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ order_id: number; payment_status: string; txn_ref: string } | null>(null);

  useEffect(() => {
    apiFetch<GatewayInfo>("/api/payments/gateway-info").then(setGw).catch(() => {});
  }, []);

  useEffect(() => {
    if (user?.phone && !contactPhone) setContactPhone(user.phone);
  }, [user, contactPhone]);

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
    if (method === "UPI" && !upiId.includes("@")) {
      setErr("Please enter a valid UPI ID (e.g. yourname@okicici) or scan the QR.");
      return;
    }
    if (method === "CARD" && (cardNum.replace(/\s+/g, "").length < 12 || !cardExp.trim() || cardCvv.length < 3)) {
      setErr("Please enter valid Card Number, Expiry (MM/YY), and CVV.");
      return;
    }

    setBusy(true);
    try {
      const payment_method = method === "COD" ? "COD" : "ONLINE";
      const res = await apiFetch<{ order_id: number; payment_status: string }>(
        "/api/orders",
        {
          method: "POST",
          body: JSON.stringify({
            items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
            payment_method,
            shipping_address: address,
            contact_phone: cleanPhone,
            gift_note: giftNote || null,
            captcha_token: capToken,
            captcha_answer: capAnswer,
          }),
        },
        token
      );
      clearCart();
      setReceipt({
        order_id: res.order_id,
        payment_status: res.payment_status,
        txn_ref: `BMC-${method}-${res.order_id}-${Date.now().toString().slice(-5)}`,
      });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Payment failed");
      setCapRefresh((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl py-4">
      <div className="rounded-3xl border border-orange-300/30 bg-[#10254b]/90 p-6 text-white shadow-2xl backdrop-blur-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-4">
          <div className="flex items-center gap-3">
            <img src="/buymecart-icon.jpg" alt="BuyMeCart Pay" className="h-11 w-11 rounded-xl shadow" />
            <div>
              <h1 className="text-lg font-extrabold">BuyMeCart Secure Payment Gateway</h1>
              <p className="text-xs text-blue-200">
                {gw.provider} · <span className="text-orange-300 font-bold">{gw.mode} MODE</span>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-300">
            <Lock className="h-3.5 w-3.5" /> 256-bit Encrypted
          </span>
        </div>

        {receipt ? (
          <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-6 text-center space-y-3">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <h2 className="text-xl font-extrabold text-white">Payment &amp; Order Confirmed!</h2>
            <p className="text-xs text-blue-100">
              Order <strong>#{receipt.order_id}</strong> · Status: <strong>{receipt.payment_status}</strong> · Ref:{" "}
              <span className="font-mono">{receipt.txn_ref}</span>
            </p>
            <p className="text-[11px] text-orange-300">Note: You can cancel within 15 minutes from My Orders.</p>
            <Link href="/orders" className="inline-block rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow">
              Track / Manage Order →
            </Link>
          </div>
        ) : !user ? (
          <div className="rounded-2xl bg-white/10 p-6 text-center space-y-3">
            <p className="text-sm font-bold">Please sign in to complete your payment.</p>
            <Link href="/auth" className="inline-block rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white">
              Go to Login
            </Link>
          </div>
        ) : cart.length === 0 ? (
          <div className="rounded-2xl bg-white/10 p-6 text-center space-y-3">
            <p className="text-sm font-bold">Your cart is empty.</p>
            <Link href="/" className="inline-block rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white">
              Browse Storefront
            </Link>
          </div>
        ) : (
          <form onSubmit={handlePay} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { id: "UPI" as const, label: "UPI / QR", icon: Smartphone },
                { id: "CARD" as const, label: "Card", icon: CreditCard },
                { id: "NETBANKING" as const, label: "NetBanking", icon: Building2 },
                { id: "COD" as const, label: "COD", icon: Truck },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => {
                      setMethod(m.id);
                      setErr(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl border py-3 text-xs font-bold transition ${
                      method === m.id
                        ? "border-orange-400 bg-orange-500 text-white shadow-lg"
                        : "border-white/20 bg-white/10 text-blue-100 hover:bg-white/20"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {m.label}
                  </button>
                );
              })}
            </div>

            {method === "UPI" && (
              <div className="grid items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 sm:grid-cols-3 text-xs">
                <div className="flex flex-col items-center justify-center rounded-xl bg-white p-3 text-slate-900">
                  <QrCode className="h-20 w-20 text-blue-950" />
                  <span className="mt-1 text-[10px] font-bold">Scan UPI QR</span>
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <div className="font-bold text-orange-300">Merchant UPI VPA: {gw.upi_vpa}</div>
                  <input
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="Enter your UPI ID (e.g. name@okaxis)"
                    className="w-full rounded-xl bg-white px-3 py-2.5 text-xs text-slate-900 outline-none"
                  />
                  <div className="text-[11px] text-blue-200">Supports GPay, PhonePe, Paytm &amp; BHIM UPI</div>
                </div>
              </div>
            )}

            {method === "CARD" && (
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 space-y-2 text-xs">
                <input
                  value={cardNum}
                  onChange={(e) => setCardNum(e.target.value)}
                  placeholder="Card Number (e.g. 4242 4242 4242 4242)"
                  className="w-full rounded-xl bg-white px-3 py-2.5 text-xs text-slate-900 outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={cardExp}
                    onChange={(e) => setCardExp(e.target.value)}
                    placeholder="MM / YY"
                    className="rounded-xl bg-white px-3 py-2.5 text-xs text-slate-900 outline-none"
                  />
                  <input
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value)}
                    placeholder="CVV"
                    type="password"
                    maxLength={4}
                    className="rounded-xl bg-white px-3 py-2.5 text-xs text-slate-900 outline-none"
                  />
                </div>
              </div>
            )}

            {method === "NETBANKING" && (
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 space-y-2.5 text-xs">
                <label className="block font-bold text-orange-300">Bank Payment Gateway / NetBanking</label>
                {gw.account_no && (
                  <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-[11px] text-emerald-100 space-y-0.5">
                    <div className="font-extrabold text-emerald-300">Merchant Bank Details</div>
                    <div>Account Name: <strong>{gw.account_name || "BuyMeCart"}</strong></div>
                    {gw.bank_name && <div>Bank: <strong>{gw.bank_name}</strong></div>}
                    <div>Account No: <strong className="font-mono">{gw.account_no}</strong></div>
                    {gw.ifsc && <div>IFSC: <strong className="font-mono">{gw.ifsc}</strong></div>}
                  </div>
                )}
                {gw.gateway_url && (
                  <a
                    href={gw.gateway_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-extrabold text-white shadow hover:bg-orange-600"
                  >
                    Open Bank Payment Portal →
                  </a>
                )}
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full rounded-xl bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none"
                >
                  <option>HDFC Bank</option>
                  <option>ICICI Bank</option>
                  <option>State Bank of India (SBI)</option>
                  <option>Axis Bank</option>
                  <option>Kotak Mahindra Bank</option>
                </select>
              </div>
            )}

            <div className="space-y-2">
              <SavedAddressSelector value={address} onChange={setAddress} />
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  required
                  type="tel"
                  maxLength={13}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Mobile Number (10 digits) *"
                  className="w-full rounded-xl bg-white px-3 py-2.5 text-xs text-slate-900 outline-none"
                />
                <input
                  value={giftNote}
                  onChange={(e) => setGiftNote(e.target.value)}
                  placeholder="Gift Note (Optional)"
                  className="w-full rounded-xl bg-white px-3 py-2.5 text-xs text-slate-900 outline-none"
                />
              </div>
              <CaptchaBox refreshSignal={capRefresh} onChange={(t, a) => { setCapToken(t); setCapAnswer(a); }} />
            </div>

            {err && <div className="rounded-xl bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200">{err}</div>}

            <div className="flex items-center justify-between border-t border-white/15 pt-3">
              <div>
                <div className="text-xs text-blue-200">Total Payable ({cart.length} items)</div>
                <div className="text-2xl font-extrabold text-white">₹{cartTotal.toFixed(2)}</div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-600 px-6 py-3 text-sm font-extrabold text-white shadow-xl hover:brightness-110"
              >
                <ShieldCheck className="h-4 w-4" />
                {busy ? "Processing..." : method === "COD" ? "Confirm COD Order" : `Pay ₹${cartTotal.toFixed(0)} via ${method}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
