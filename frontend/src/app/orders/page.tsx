"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, History, Package, ShieldAlert, Trash2, UserCheck, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useApp } from "@/context/AppContext";
import { SavedAddressSelector } from "@/components/SavedAddressSelector";

interface OrderRecord {
  id: number;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  order_status: string;
  shipping_address: string;
  gift_note?: string | null;
  created_at: string;
  cancel_seconds_left: number;
  items: {
    product_id: number;
    product_name: string;
    unit_label: string;
    quantity: number;
    unit_price: number;
  }[];
}

export default function OrdersPage() {
  const { user, token, authReady, logout } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [profileAddr, setProfileAddr] = useState("");

  const loadOrders = () => {
    if (!token) return;
    apiFetch<OrderRecord[]>("/api/orders/my", {}, token)
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authReady) return;
    if (!token) {
      setLoading(false);
      return;
    }
    loadOrders();
  }, [authReady, token]);

  // Live 1s countdown tick for 15-minute cancellation timer
  useEffect(() => {
    const t = setInterval(() => {
      setOrders((prev) =>
        prev.map((o) =>
          o.cancel_seconds_left > 0 ? { ...o, cancel_seconds_left: o.cancel_seconds_left - 1 } : o
        )
      );
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const handleCancel = async (orderId: number) => {
    if (!token) return;
    setMsg(null);
    try {
      await apiFetch(`/api/orders/${orderId}/cancel`, { method: "POST" }, token);
      setMsg(`Order #${orderId} cancelled & stock restored.`);
      loadOrders();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not cancel order");
    }
  };

  const fmtTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  if (!authReady || loading) {
    return <div className="py-12 text-center text-sm text-blue-100">Loading your order history...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-orange-300/30 bg-[#10254b]/85 p-8 text-center text-white shadow-xl backdrop-blur-xl space-y-3">
        <ShieldAlert className="mx-auto h-10 w-10 text-orange-400" />
        <h1 className="text-lg font-extrabold">Login Required</h1>
        <p className="text-xs text-blue-200">
          Apne pichhle orders aur delivery status dekhne ke liye login karein.
        </p>
        <Link href="/auth" className="inline-block rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow">
          Go to Login
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-3xl border border-orange-300/30 bg-[#10254b]/85 px-6 py-4 text-white shadow-md backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-500 text-white">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold">My BuyMeCart Orders</h1>
            <p className="text-xs text-blue-200">Saved in database for {user.email} · 15-min cancel window</p>
          </div>
        </div>
        <Link href="/" className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow">
          Shop More
        </Link>
      </div>

      {msg && (
        <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-2.5 text-xs font-bold text-emerald-200">
          {msg}
        </div>
      )}

      {/* Customer Profile, Unique ID, Saved Addresses & Safe Account Deletion */}
      <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 p-5 text-white shadow-lg backdrop-blur-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-5 w-5 text-orange-400" />
            <div>
              <h2 className="text-sm font-extrabold text-white">
                {user.name} <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-orange-300">ID #{user.id}</span>
              </h2>
              <p className="text-[11px] text-blue-200">{user.email} · Role: {user.role}</p>
            </div>
          </div>
          {user.role !== "admin" && (
            <button
              onClick={async () => {
                if (!token) return;
                if (!window.confirm("Delete your account? Only your account will be deactivated; no other customer or distributor data is affected.")) return;
                await apiFetch("/api/auth/me", { method: "DELETE" }, token);
                logout();
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/35"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete My Account
            </button>
          )}
        </div>
        <SavedAddressSelector value={profileAddr} onChange={setProfileAddr} />
      </section>

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 p-10 text-center text-sm text-blue-200 backdrop-blur-xl">
          Abhi tak koi order nahi mila.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => (
            <div
              key={o.id}
              className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 p-5 text-white shadow-lg backdrop-blur-xl space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Package className="h-4 w-4 text-orange-400" />
                  <span className="text-sm font-extrabold">Order #{o.id}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${o.order_status === "CANCELLED" ? "bg-rose-500/30 text-rose-200" : "bg-blue-500/30 text-blue-100"}`}>
                    {o.order_status}
                  </span>
                  <span className="rounded-full bg-orange-500/30 px-2.5 py-0.5 text-[11px] font-bold text-orange-200">
                    {o.payment_method} · {o.payment_status}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {o.cancel_seconds_left > 0 && o.order_status !== "CANCELLED" ? (
                    <button
                      onClick={() => handleCancel(o.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white shadow hover:bg-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel ({fmtTimer(o.cancel_seconds_left)})
                    </button>
                  ) : (
                    o.order_status !== "CANCELLED" && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-blue-300">
                        <Clock className="h-3 w-3" /> Cancel window closed
                      </span>
                    )
                  )}
                  <div className="text-base font-extrabold text-orange-300">₹{o.total_amount}</div>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {o.items.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-xs">
                    <span className="font-bold text-white">
                      {it.product_name} ({it.unit_label}) × {it.quantity}
                    </span>
                    <span className="font-semibold text-orange-200">₹{it.unit_price * it.quantity}</span>
                  </div>
                ))}
              </div>

              <div className="text-xs text-blue-200">
                <strong className="text-white">Address:</strong> {o.shipping_address}
                {o.gift_note ? ` · Gift Note: "${o.gift_note}"` : ""}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
