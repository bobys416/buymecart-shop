"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { API_BASE, apiFetch, isVideoMedia, mediaUrl } from "@/lib/api";
import { UserProfile, useApp } from "@/context/AppContext";
import ImageStudioModal from "@/components/ImageStudioModal";
import { TwoFactorChallenge, TwoFactorPrompt } from "@/components/TwoFactorPrompt";

interface AlertItem {
  id: number;
  order_id: number;
  channel: string;
  message: string;
  status: string;
  is_read: number;
}

interface Overview {
  total_revenue: number;
  total_orders: number;
  total_customers: number;
  total_distributors: number;
  category_sales: {
    category_slug: string;
    category_name: string;
    revenue: number;
    units_sold: number;
    has_sales: boolean;
  }[];
  zero_sales_products: {
    id: number;
    name: string;
    category_slug: string;
    selling_price: number;
  }[];
}

interface AdminOrder {
  id: number;
  customer_name: string;
  customer_phone?: string | null;
  customer_email: string;
  shipping_address?: string;
  gift_note?: string | null;
  total_amount: number;
  tax_amount: number;
  delivery_fee: number;
  payment_method: string;
  payment_status: string;
  order_status: string;
  created_at: string;
  items: { order_item_id: number; distributor_id: number; product_name: string; unit_label: string; quantity: number; unit_price: number; fulfillment_status: string; customer_delivery_fee: number; porter_booking_reference?: string; porter_quoted_fare?: number; porter_actual_fare?: number; porter_cost_verified?: boolean; delivery_proof_url?: string }[];
}

interface AdminProduct {
  id: number;
  name: string;
  description?: string;
  category_slug: string;
  internal_partner: string;
  base_cost: number;
  selling_price: number;
  unit_label: string;
  stock_qty: number;
  promo_image_url?: string;
  is_approved: boolean;
  is_active?: boolean;
}

interface AdminDistributor {
  id: number;
  name: string;
  email: string;
  phone?: string;
  internal_partner_name: string | null;
  is_verified?: boolean;
  is_active?: boolean;
  deleted_at?: string | null;
  total_earned: number;
  total_paid: number;
  pending_balance: number;
  pending_review?: number;
}

interface AdminCustomer {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  is_verified: boolean;
  is_active: boolean;
  deleted_at?: string | null;
  created_at: string;
  order_count: number;
  total_spent: number;
}

type AdminTab = "overview" | "orders" | "catalog" | "distributors" | "settlements" | "settings";

interface SettlementBatch {
  id: number;
  distributor_id: number;
  distributor_name: string;
  internal_partner_name?: string | null;
  business_date: string;
  product_value: number;
  commission_amount: number;
  delivery_reimbursement: number;
  approved_adjustments: number;
  deductions: number;
  net_payable: number;
  status: "PENDING_APPROVAL" | "APPROVED" | "PAID" | "ON_HOLD";
  approval_reference?: string | null;
  payout_reference?: string | null;
  items: { order_item_id: number; order_id: number; product_name: string; product_value: number; commission_amount: number; distributor_share: number; delivery_reimbursement: number }[];
}

interface RefundRecord {
  id: number;
  order_id: number;
  amount: number;
  status: string;
  reason: string;
  customer_name: string;
  payment_reference?: string | null;
  gateway_order_id?: string | null;
  gateway_reference?: string | null;
}

export default function AdminPage() {
  const { user, token, authReady, setSession, logout } = useApp();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [distributors, setDistributors] = useState<AdminDistributor[]>([]);
  const [settlements, setSettlements] = useState<SettlementBatch[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [editingProduct, setEditingProduct] = useState<AdminProduct | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "pending">("all");
  const [auditMonth, setAuditMonth] = useState("2026-11");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Offers state
  const [offerTitle, setOfferTitle] = useState("");
  const [offerSub, setOfferSub] = useState("");
  const [offerDisc, setOfferDisc] = useState("20");
  const [offerCat, setOfferCat] = useState("all");
  const [studioTarget, setStudioTarget] = useState<{ file: File; product: AdminProduct } | null>(null);

  // Email & Payment Gateway Settings state
  const [settingsForm, setSettingsForm] = useState<Record<string, string>>({
    smtp_host: "",
    smtp_port: "465",
    smtp_user: "",
    smtp_pass: "",
    pg_provider: "Razorpay / UPI",
    pg_mode: "TEST",
    pg_upi_vpa: "buymecart@okicici",
    pg_key_id: "",
    pg_delivery_fee: "55",
    pg_tax_rate: "0",
  });

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<TwoFactorChallenge | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");

  // Add Item state
  const [newItemName, setNewItemName] = useState("");
  const [newItemCat, setNewItemCat] = useState("sweets-snacks");
  const [newItemDist, setNewItemDist] = useState("");
  const [newItemBase, setNewItemBase] = useState("200");
  const [newItemSell, setNewItemSell] = useState("299");

  // New distributor form
  const [distName, setDistName] = useState("");
  const [distEmail, setDistEmail] = useState("");
  const [distPartner, setDistPartner] = useState("");
  const [distPass, setDistPass] = useState("Partner@123");

  const loadAll = async () => {
    if (!token) return;
    const [ov, ord, pr, ds, cs, al, st, rf] = await Promise.all([
      apiFetch<Overview>("/api/admin/overview", {}, token),
      apiFetch<AdminOrder[]>("/api/admin/orders", {}, token),
      apiFetch<AdminProduct[]>("/api/admin/products", {}, token),
      apiFetch<AdminDistributor[]>("/api/admin/distributors", {}, token),
      apiFetch<AdminCustomer[]>("/api/admin/customers", {}, token),
      apiFetch<{ unread_count: number; alerts: AlertItem[] }>("/api/admin/alerts", {}, token),
      apiFetch<SettlementBatch[]>("/api/admin/settlements", {}, token),
      apiFetch<RefundRecord[]>("/api/admin/refunds", {}, token),
    ]);
    setOverview(ov);
    setOrders(ord);
    setProducts(pr);
    setDistributors(ds);
    setSettlements(st);
    setRefunds(rf);
    setCustomers(cs);
    if (!newItemDist && ds.length > 0) setNewItemDist(String(ds[0].id));
    setAlerts(al.alerts);
    setUnreadAlerts(al.unread_count);
  };

  useEffect(() => {
    if (authReady && token && user?.role === "admin") {
      loadAll().catch(() => {});
      const timer = setInterval(() => loadAll().catch(() => {}), 5000);
      return () => clearInterval(timer);
    }
  }, [authReady, token, user]);

  const handleUpdateProduct = async (p: AdminProduct, patch: Partial<AdminProduct>) => {
    if (!token) return;
    await apiFetch(`/api/admin/products/${p.id}`, { method: "PATCH", body: JSON.stringify(patch) }, token);
    setStatusMsg(`Updated "${p.name}"`);
    await loadAll();
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newItemDist) return;
    await apiFetch(
      "/api/admin/products",
      {
        method: "POST",
        body: JSON.stringify({
          name: newItemName,
          category_slug: newItemCat,
          distributor_id: Number(newItemDist),
          base_cost: Number(newItemBase),
          selling_price: Number(newItemSell),
          unit_label: "500g",
        }),
      },
      token
    );
    setNewItemName("");
    setStatusMsg("New item added & published to BuyMeCart!");
    await loadAll();
  };

  const handleExportExcel = async () => {
    if (!token) return;
    const res = await fetch(`${API_BASE}/api/admin/rate-card/export`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "buymecart_rate_card.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMonthlyCAExport = async () => {
    if (!token) return;
    const res = await fetch(`${API_BASE}/api/admin/monthly-export?month=${auditMonth}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `buymecart_ca_audit_${auditMonth}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Downloaded CA Monthly Audit Excel (${auditMonth})!`);
  };

  const uploadRowMedia = async (p: AdminProduct, file: File) => {
    if (!token) return;
    const form = new FormData();
    form.append("file", file);
    form.append("title", p.name);
    form.append("category_slug", p.category_slug);
    form.append("price_label", `₹${p.selling_price}`);
    const media = await apiFetch<{ raw_image_url: string; promo_image_url: string; promo_gif_url: string }>(
      "/api/distributor/upload-media",
      { method: "POST", body: form },
      token
    );
    await handleUpdateProduct(p, {
      promo_image_url: media.promo_image_url,
    });
  };

  const handleDeleteProduct = async (p: AdminProduct) => {
    if (!token) return;
    if (!window.confirm(`Delete "${p.name}" permanently from BuyMeCart?`)) return;
    await apiFetch(`/api/admin/products/${p.id}`, { method: "DELETE" }, token);
    setStatusMsg(`Deleted "${p.name}"`);
    await loadAll();
  };

  const handleToggleUserStatus = async (userId: number, currentActive: boolean, label: string) => {
    if (!token) return;
    await apiFetch(`/api/admin/users/${userId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: !currentActive }),
    }, token);
    setStatusMsg(`${label} is now ${!currentActive ? "Active" : "Disabled"}`);
    await loadAll();
  };

  const handleDeleteUser = async (userId: number, label: string) => {
    if (!token) return;
    if (!window.confirm(
      `Delete ${label}'s account? Login and personal profile data will be removed. Historical orders and payouts will be kept. Accounts with open orders must be completed or cancelled first. This cannot be undone.`
    )) return;

    try {
      await apiFetch(`/api/admin/users/${userId}`, { method: "DELETE" }, token);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Unable to delete this account.");
      return;
    }

    setStatusMsg("Account deleted. Historical orders and payouts were retained.");
    try {
      await loadAll();
    } catch (error) {
      window.alert(
        `Account deleted, but the account list could not refresh: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  };

  const handleRowImageUpload = async (p: AdminProduct, file: File) => {
    if (file.type.startsWith("image/")) {
      setStudioTarget({ file, product: p });
      return;
    }
    await uploadRowMedia(p, file);
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    await apiFetch(
      "/api/offers",
      {
        method: "POST",
        body: JSON.stringify({
          title: offerTitle,
          subtitle: offerSub,
          badge_text: "FESTIVE OFFER",
          discount_percent: Number(offerDisc),
          category_slug: offerCat,
        }),
      },
      token
    );
    setOfferTitle("");
    setOfferSub("");
    setStatusMsg("Offer banner published to BuyMeCart Storefront!");
  };

  const handleImportExcel = async (file: File) => {
    if (!token) return;
    const form = new FormData();
    form.append("file", file);
    const res = await apiFetch<{ updated_count: number }>("/api/admin/rate-card/import", { method: "POST", body: form }, token);
    setStatusMsg(`Excel rate card imported: ${res.updated_count} products updated!`);
    await loadAll();
  };

  const handleAddDistributor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    await apiFetch(
      "/api/admin/distributors",
      {
        method: "POST",
        body: JSON.stringify({
          name: distName,
          email: distEmail,
          password: distPass,
          internal_partner_name: distPartner,
        }),
      },
      token
    );
    setDistName("");
    setDistEmail("");
    setDistPartner("");
    setStatusMsg("New distributor added & activated!");
    await loadAll();
  };

  const handleGenerateSettlements = async () => {
    if (!token) return;
    const business_date = window.prompt("Business date to settle (YYYY-MM-DD):", new Date().toISOString().slice(0, 10));
    if (!business_date) return;
    const result = await apiFetch<{ batches: SettlementBatch[] }>("/api/admin/settlements/generate", {
      method: "POST", body: JSON.stringify({ business_date }),
    }, token);
    setStatusMsg(`Generated ${result.batches.length} settlement batch(es) for ${business_date}`);
    await loadAll();
  };

  const handleApproveSettlement = async (batch: SettlementBatch) => {
    if (!token) return;
    const approval_reference = window.prompt(`Approve ₹${batch.net_payable} for ${batch.internal_partner_name || batch.distributor_name}. Enter approval reference:`)?.trim();
    if (!approval_reference) return;
    const adjustmentInput = window.prompt("Approved positive adjustment in ₹ (blank for 0):", "0");
    if (adjustmentInput === null) return;
    const deductionInput = window.prompt("Approved deduction in ₹ (blank for 0):", "0");
    if (deductionInput === null) return;
    const approved_adjustments = Number(adjustmentInput || 0);
    const deductions = Number(deductionInput || 0);
    if (!Number.isFinite(approved_adjustments) || !Number.isFinite(deductions) || approved_adjustments < 0 || deductions < 0) return;
    await apiFetch(`/api/admin/settlements/${batch.id}/approve`, { method: "PATCH", body: JSON.stringify({ approval_reference, approved_adjustments, deductions }) }, token);
    setStatusMsg(`Settlement #${batch.id} approved`);
    await loadAll();
  };

  const handlePaySettlement = async (batch: SettlementBatch) => {
    if (!token) return;
    const payout_reference = window.prompt(`After sending ₹${batch.net_payable} to ${batch.internal_partner_name || batch.distributor_name}, enter the bank transaction reference:`)?.trim();
    if (!payout_reference) return;
    await apiFetch(`/api/admin/settlements/${batch.id}/pay`, { method: "POST", body: JSON.stringify({ payout_reference }) }, token);
    setStatusMsg(`Settlement #${batch.id} payout recorded`);
    await loadAll();
  };

  const handleDownloadSettlement = (batch: SettlementBatch) => {
    const rows = [
      ["Order item", "Order", "Product", "Product value", "15% commission", "85% share", "Porter reimbursement"],
      ...batch.items.map((item) => [item.order_item_id, item.order_id, item.product_name, item.product_value, item.commission_amount, item.distributor_share, item.delivery_reimbursement]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `buymecart-settlement-${batch.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCompleteRefund = async (refund: RefundRecord) => {
    if (!token) return;
    const manual_reference = window.prompt(`If you refunded manually, enter the bank reference for order #${refund.order_id}. Leave blank to use the gateway refund API:`)?.trim();
    if (!refund.gateway_order_id && !manual_reference) return;
    if (!window.confirm(`Complete ₹${refund.amount} refund for order #${refund.order_id}?`)) return;
    await apiFetch(`/api/admin/refunds/${refund.id}/complete`, { method: "POST", body: JSON.stringify({ manual_reference }) }, token);
    setStatusMsg(`Refund #${refund.id} completed`);
    await loadAll();
  };

  if (!authReady) {
    return <div className="flex min-h-screen items-center justify-center bg-[#eaf1fc] text-sm font-semibold text-blue-200">Loading Admin Portal...</div>;
  }

  if (!user || user.role !== "admin") {
    const submitAdminLogin = async (e: React.FormEvent) => {
      e.preventDefault();
      setLoginErr(null);
      setLoginBusy(true);
      try {
        const res = await apiFetch<{
          access_token?: string;
          user?: UserProfile;
          role?: string;
          two_factor_setup_required?: boolean;
          setup_token?: string;
          secret?: string;
          otpauth_url?: string;
          two_factor_required?: boolean;
          challenge_token?: string;
        }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: loginEmail,
            password: loginPass,
          }),
        });
        if (res.role && res.role !== "admin") {
          setLoginErr("This portal is restricted to Admin accounts.");
          return;
        }
        if (res.two_factor_setup_required && res.setup_token && res.secret) {
          setTwoFactorChallenge({
            stage: "setup",
            token: res.setup_token,
            secret: res.secret,
            otpauthUrl: res.otpauth_url,
          });
          return;
        }
        if (res.two_factor_required && res.challenge_token) {
          setTwoFactorChallenge({ stage: "verify", token: res.challenge_token });
          return;
        }
        if (!res.access_token || !res.user) throw new Error("Login response was incomplete");
        if (res.user.role !== "admin") {
          setLoginErr("This portal is restricted to Admin accounts.");
          return;
        }
        setSession(res.access_token, res.user);
      } catch (err) {
        setLoginErr(err instanceof Error ? err.message : "Login failed");
      } finally {
        setLoginBusy(false);
      }
    };

    const submitTwoFactor = async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (!twoFactorChallenge) return;
      setLoginErr(null);
      setLoginBusy(true);
      try {
        const res = await apiFetch<{ access_token: string; user: UserProfile }>(
          "/api/auth/2fa/verify",
          { method: "POST", body: JSON.stringify({ code: twoFactorCode }) },
          twoFactorChallenge.token
        );
        if (res.user.role !== "admin") throw new Error("This portal is restricted to Admin accounts.");
        setSession(res.access_token, res.user);
      } catch (err) {
        setLoginErr(err instanceof Error ? err.message : "Two-factor verification failed");
      } finally {
        setLoginBusy(false);
      }
    };

    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#e7effd] via-[#f4f7fe] to-[#e3ecfb] p-4">
        <div className="w-full max-w-md rounded-3xl border border-white bg-[#10254b]/85 text-white p-8 shadow-[0_24px_60px_rgba(37,99,235,0.12)] backdrop-blur-2xl space-y-5">
          <div className="text-center space-y-1">
            <img src="/buymecart-icon.jpg" alt="BuyMeCart Admin" className="mx-auto h-14 w-14 rounded-2xl shadow-md" />
            <h1 className="pt-2 text-xl font-extrabold text-white">BuyMeCart Admin Central</h1>
            <p className="text-xs text-blue-200/80">Sign in to manage catalog, rate cards, orders &amp; payouts</p>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{loginErr}</div>}
          {twoFactorChallenge ? (
            <TwoFactorPrompt
              challenge={twoFactorChallenge}
              code={twoFactorCode}
              busy={loginBusy}
              onCodeChange={setTwoFactorCode}
              onSubmit={submitTwoFactor}
              onCancel={() => {
                setTwoFactorChallenge(null);
                setTwoFactorCode("");
                setLoginErr(null);
              }}
            />
          ) : (
          <form onSubmit={submitAdminLogin} className="space-y-3">
            <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="Admin Email" className="w-full rounded-2xl border border-slate-200 bg-white text-slate-900 px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-600" />
            <input type="password" required value={loginPass} onChange={(e) => setLoginPass(e.target.value)} placeholder="Password" className="w-full rounded-2xl border border-slate-200 bg-white text-slate-900 px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-600" />
            <button type="submit" disabled={loginBusy} className="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 py-3 text-sm font-extrabold text-white shadow-lg">
              {loginBusy ? "Signing in..." : "Login to Admin Central"}
            </button>
          </form>
          )}
        </div>
      </div>
    );
  }

  const activeCount = products.filter((p) => p.is_approved).length;
  const pendingCount = products.length - activeCount;
  const orderedCount = Math.max(0, products.length - (overview?.zero_sales_products.length ?? 0));
  const orderedPct = products.length ? Math.round((orderedCount / products.length) * 100) : 0;

  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.internal_partner.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;
    if (filterStatus === "active") return p.is_approved;
    if (filterStatus === "pending") return !p.is_approved;
    return true;
  });

  const NAV: { id: AdminTab; label: string; icon: any; badge?: number }[] = [
    { id: "overview", label: "Dashboard", icon: LayoutDashboard },
    { id: "catalog", label: "Products & Rate Card", icon: Package },
    { id: "orders", label: "Orders & Payments", icon: ShoppingBag, badge: orders.length },
    { id: "distributors", label: "Distributors", icon: Users, badge: distributors.length },
    { id: "settlements", label: "Daily Settlements", icon: Wallet, badge: settlements.filter((b) => b.status !== "PAID").length },
    { id: "settings", label: "Email & Gateway Setup", icon: Wallet },
  ];

  return (
    <div className="relative z-10 min-h-screen p-3 md:p-5">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-5 md:flex-row">
        {/* Left Collapsible & Responsive Sidebar */}
        <aside
          className={`flex w-full shrink-0 flex-col rounded-3xl border border-white/25 bg-[#0f2244]/85 p-3.5 text-white shadow-2xl backdrop-blur-2xl transition-all duration-300 md:self-start md:sticky md:top-4 ${
            sidebarCollapsed ? "md:w-20" : "md:w-60"
          }`}
        >
          <div>
            <div className={`flex ${sidebarCollapsed ? "flex-col items-center gap-2" : "items-center justify-between"} px-1 pb-4 border-b border-white/10`}>
              <div className="flex items-center gap-2.5">
                <img src="/buymecart-icon.jpg" alt="BuyMeCart" className="h-9 w-9 min-h-9 min-w-9 shrink-0 rounded-xl object-cover shadow-sm" />
                {!sidebarCollapsed && (
                  <div className="truncate">
                    <div className="text-sm font-extrabold text-white">BuyMeCart</div>
                    <div className="text-[11px] font-semibold text-orange-400">Admin Central</div>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setSidebarCollapsed((c) => !c)}
                  aria-label="Toggle Sidebar"
                  title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
                  className="hidden rounded-xl bg-white/10 p-1.5 text-blue-100 hover:bg-white/20 md:inline-flex"
                >
                  {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                </button>
                <button
                  onClick={() => setMobileMenuOpen((m) => !m)}
                  aria-label="Toggle Menu"
                  className="rounded-xl bg-white/10 p-2 text-white md:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <button onClick={logout} aria-label="Logout" title="Logout" className="rounded-xl bg-white/10 p-2 text-white md:hidden">
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>

            <nav className={`mt-4 flex-col gap-1.5 ${mobileMenuOpen ? "flex" : "hidden md:flex"}`}>
              {NAV.map((n) => {
                const Icon = n.icon;
                const active = tab === n.id;
                return (
                  <button
                    key={n.id}
                    onClick={() => {
                      setTab(n.id);
                      setMobileMenuOpen(false);
                    }}
                    title={n.label}
                    className={`flex items-center ${sidebarCollapsed ? "justify-center" : "justify-between"} rounded-2xl px-3 py-2.5 text-xs font-bold transition ${
                      active
                        ? "bg-gradient-to-r from-orange-500 to-amber-600 text-white shadow-md"
                        : "text-blue-100 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!sidebarCollapsed && <span>{n.label}</span>}
                    </span>
                    {!sidebarCollapsed && n.badge !== undefined && (
                      <span className="ml-2 rounded-full bg-blue-900 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        {n.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-6 hidden space-y-3 md:block">
            {!sidebarCollapsed && (
              <div className="rounded-2xl border border-orange-400/30 bg-white/10 p-3.5">
                <div className="text-xs font-extrabold text-white">CA Monthly Audit</div>
                <input
                  type="month"
                  value={auditMonth}
                  onChange={(e) => setAuditMonth(e.target.value)}
                  className="mt-2 w-full rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-900"
                />
                <button onClick={handleMonthlyCAExport} className="mt-2 w-full rounded-xl bg-orange-500 py-1.5 text-[11px] font-bold text-white shadow hover:bg-orange-600">
                  Export CA Excel →
                </button>
              </div>
            )}

            {!sidebarCollapsed && (
              <a
                href="mailto:info@buymecart.in"
                className="block rounded-2xl border border-white/15 bg-white/10 px-3 py-2 text-[11px] text-blue-100 hover:bg-white/20"
              >
                <div className="font-bold text-orange-300">Help &amp; Support</div>
                <div>info@buymecart.in</div>
              </a>
            )}

            <div className={`flex items-center ${sidebarCollapsed ? "justify-center" : "justify-between"} rounded-2xl bg-white/10 px-3 py-2.5`}>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-white">{user.name}</div>
                  <div className="truncate text-[10px] text-orange-300">Super Admin</div>
                </div>
              )}
              <button onClick={logout} aria-label="Logout" title="Logout" className="rounded-xl p-1.5 text-blue-200 hover:bg-rose-600 hover:text-white">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Frosted Content */}
        <div className="flex-1 space-y-5">
          {/* Top Search & Action Header */}
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white px-4 py-3 shadow-[0_10px_30px_rgba(37,99,235,0.06)] backdrop-blur-2xl">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search SKU, product, or internal partner..."
                className="w-full rounded-2xl border border-slate-200/80 bg-[#17315e]/85 text-white py-2 pl-10 pr-4 text-xs text-slate-900 outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={async () => {
                  if (token && unreadAlerts > 0) {
                    await apiFetch("/api/admin/alerts/mark-read", { method: "POST" }, token);
                    loadAll();
                  }
                }}
                className="relative rounded-2xl border border-white bg-[#17315e]/85 text-white p-2.5 text-blue-100 shadow-sm hover:bg-white"
                title="Live Order Alerts"
              >
                <Bell className="h-4 w-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadAlerts}
                  </span>
                )}
              </button>
              <button
                onClick={() => setTab("catalog")}
                className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110"
              >
                <Plus className="h-4 w-4" /> Add Listing
              </button>
            </div>
          </header>

          {statusMsg && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-bold text-emerald-900">
              {statusMsg}
            </div>
          )}

          {tab === "overview" && (
            <>
              {/* Hero Greeting + 4 KPI Cards */}
              <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-[0_14px_40px_rgba(37,99,235,0.07)] backdrop-blur-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 className="text-2xl font-extrabold text-white">Good Day, Admin 👋</h1>
                    <p className="text-xs text-blue-200/80">Here&apos;s what&apos;s happening across BuyMeCart today.</p>
                  </div>
                  <img src="/buymecart-logo.jpg" alt="BuyMeCart" className="h-14 w-auto rounded-2xl object-contain" />
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">Total Products</div>
                    <div className="mt-1 text-2xl font-extrabold text-white">{products.length}</div>
                    <div className="mt-1 text-[11px] font-bold text-emerald-600">↑ {activeCount} Live</div>
                  </div>
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">Total Orders</div>
                    <div className="mt-1 text-2xl font-extrabold text-white">{overview?.total_orders ?? 0}</div>
                    <div className="mt-1 text-[11px] font-bold text-blue-600">{overview?.total_customers ?? 0} Customers</div>
                  </div>
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">Partners</div>
                    <div className="mt-1 text-2xl font-extrabold text-white">{overview?.total_distributors ?? 0}</div>
                    <div className="mt-1 text-[11px] font-bold text-orange-600">Active Suppliers</div>
                  </div>
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">Total Sales</div>
                    <div className="mt-1 text-2xl font-extrabold text-white">₹{overview?.total_revenue ?? 0}</div>
                    <div className="mt-1 text-[11px] font-bold text-emerald-600">Online payments</div>
                  </div>
                </div>
              </section>

              {/* Bento Grid: Left Table + Donut/Activity | Right Quick Actions + Chart + Categories */}
              <div className="grid gap-5 xl:grid-cols-12">
                <div className="space-y-5 xl:col-span-8">
                  {/* Product Listings Preview */}
                  <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-[0_14px_40px_rgba(37,99,235,0.07)] backdrop-blur-2xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-extrabold text-white">Product Listings</h2>
                        <p className="text-xs text-blue-200/80">Manage, approve &amp; update selling prices</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(["all", "active", "pending"] as const).map((f) => (
                          <button
                            key={f}
                            onClick={() => setFilterStatus(f)}
                            className={`rounded-full px-3 py-1 text-[11px] font-bold capitalize ${
                              filterStatus === f ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-blue-200"
                            }`}
                          >
                            {f} ({f === "all" ? products.length : f === "active" ? activeCount : pendingCount})
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-white">
                        <thead>
                          <tr className="border-b border-slate-100 text-blue-200/80">
                            <th className="py-2 pr-3">Product</th>
                            <th className="py-2 pr-3">Partner</th>
                            <th className="py-2 pr-3">Price ₹</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredProducts.slice(0, 7).map((p) => (
                            <tr key={p.id}>
                              <td className="py-2.5 pr-3">
                                <div className="flex items-center gap-2.5">
                                  <img src={mediaUrl(p.promo_image_url)} alt={p.name} className="h-9 w-9 rounded-xl object-cover" />
                                  <div>
                                    <div className="font-bold text-white">{p.name}</div>
                                    <div className="text-[10px] text-blue-200/80">{p.unit_label} · {p.category_slug}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 text-blue-200">{p.internal_partner}</td>
                              <td className="py-2.5 pr-3 font-bold text-white">₹{p.selling_price}</td>
                              <td className="py-2.5">
                                <button
                                  onClick={() => handleUpdateProduct(p, { is_approved: !p.is_approved })}
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                    p.is_approved ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {p.is_approved ? "Active" : "Pending"}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Inventory / Order Donut + Recent Multi-Channel Activity */}
                  <div className="grid gap-5 md:grid-cols-2">
                    <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-3">
                      <h3 className="text-sm font-extrabold text-white">Order Coverage Overview</h3>
                      <div className="flex items-center gap-5">
                        <svg viewBox="0 0 36 36" className="h-24 w-24 shrink-0">
                          <path
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            fill="none"
                            stroke="#e2e8f0"
                            strokeWidth="3.8"
                          />
                          <path
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            fill="none"
                            stroke="#10b981"
                            strokeWidth="3.8"
                            strokeDasharray={`${orderedPct}, 100`}
                          />
                          <text x="18" y="20.5" textAnchor="middle" className="fill-slate-900 text-[7px] font-extrabold">
                            {products.length}
                          </text>
                        </svg>
                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                            <span className="font-semibold text-blue-100">Ordered: {orderedCount} ({orderedPct}%)</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                            <span className="font-semibold text-blue-100">Not Ordered: {overview?.zero_sales_products.length ?? 0}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-white">Recent Multi-Channel Alerts</h3>
                        <Activity className="h-4 w-4 text-blue-600" />
                      </div>
                      <div className="space-y-2 max-h-36 overflow-y-auto">
                        {alerts.length === 0 ? (
                          <div className="text-xs text-blue-200/80">New orders will trigger Portal, WhatsApp, Email &amp; SMS alerts here.</div>
                        ) : (
                          alerts.slice(0, 4).map((a) => (
                            <div key={a.id} className="flex items-center justify-between rounded-xl bg-[#17315e]/85 text-white px-3 py-2 text-[11px]">
                              <span className="truncate font-semibold text-slate-800">{a.message}</span>
                              <span className="ml-2 shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 font-bold text-blue-700">
                                {a.channel}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Rail */}
                <div className="space-y-5 xl:col-span-4">
                  <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-2.5">
                    <h3 className="text-sm font-extrabold text-white">Quick Actions</h3>
                    <button onClick={() => setTab("catalog")} className="flex w-full items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-blue-50">
                      <span className="flex items-center gap-2"><PackagePlus className="h-4 w-4 text-blue-600" /> Add New Product</span>
                      <span>›</span>
                    </button>
                    <label className="flex w-full cursor-pointer items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-orange-50">
                      <span className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-orange-500" /> Bulk Excel Rate Upload</span>
                      <span>›</span>
                      <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportExcel(f); }} />
                    </label>
                    <button onClick={() => setTab("orders")} className="flex w-full items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-blue-50">
                      <span className="flex items-center gap-2"><ShoppingBag className="h-4 w-4 text-indigo-600" /> View Orders &amp; Payments</span>
                      <span>›</span>
                    </button>
                    <button onClick={() => setTab("distributors")} className="flex w-full items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-emerald-50">
                      <span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-emerald-600" /> Settle Partner Payouts</span>
                      <span>›</span>
                    </button>
                  </div>

                  {/* Sales Performance Sparkline */}
                  <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-white">Sales Performance</h3>
                      <TrendingUp className="h-4 w-4 text-emerald-600" />
                    </div>
                    <div className="text-2xl font-extrabold text-white">₹{overview?.total_revenue ?? 0}</div>
                    <svg viewBox="0 0 220 60" className="w-full h-16">
                      <path d="M0 50 Q 40 42, 70 35 T 130 25 T 180 18 T 220 8" fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                  </div>

                  {/* Top Categories */}
                  <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-white">Top Categories</h3>
                      <BarChart3 className="h-4 w-4 text-blue-600" />
                    </div>
                    <div className="space-y-2.5">
                      {overview?.category_sales.map((c) => (
                        <div key={c.category_slug} className="space-y-1 text-xs">
                          <div className="flex justify-between font-bold text-slate-800">
                            <span>{c.category_name}</span>
                            <span>{c.units_sold} sold</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-blue-600 to-orange-500"
                              style={{ width: `${Math.min(100, Math.max(8, c.units_sold * 20))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === "orders" && (
            <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-xl backdrop-blur-2xl space-y-4">
              <h2 className="text-base font-extrabold text-white">All Orders &amp; Payments ({orders.length})</h2>
              <p className="text-xs text-blue-200">Confirm online payments only after they appear in the BuyMeCart payment account. Only paid orders can be fulfilled.</p>
              <div className="space-y-3">
                {orders.map((o) => (
                  <div key={o.id} className="rounded-2xl border border-slate-200 bg-[#17315e]/90 text-white p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-extrabold text-white">
                        Order #{o.id} · {o.customer_name}{" "}
                        {o.customer_phone && (
                          <a href={`tel:${o.customer_phone}`} className="text-orange-300 hover:underline">
                            ({o.customer_phone})
                          </a>
                        )}{" "}
                        · {o.customer_email}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-900">{o.payment_method} · {o.payment_status}</span>
                        {o.payment_method === "ONLINE" && o.payment_status === "PAYMENT_PENDING" && (
                          <button
                            onClick={async () => {
                              if (!token || !window.confirm(`Confirm payment for order #${o.id} only after verifying the credit in your payment account?`)) return;
                              const paymentReference = window.prompt("Enter the gateway or bank transaction reference:")?.trim();
                              if (!paymentReference) return;
                              await apiFetch(`/api/admin/orders/${o.id}/payment`, { method: "PATCH", body: JSON.stringify({ payment_reference: paymentReference }) }, token);
                              setStatusMsg(`Payment confirmed for order #${o.id}`);
                              loadAll();
                            }}
                            className="rounded-full bg-emerald-600 px-2.5 py-1 font-bold text-white"
                          >
                            Confirm received payment
                          </button>
                        )}
                        <select
                          value={o.order_status}
                          onChange={async (e) => {
                            if (!token) return;
                            await apiFetch(`/api/admin/orders/${o.id}/status`, { method: "PATCH", body: JSON.stringify({ order_status: e.target.value }) }, token);
                            setStatusMsg(`Order #${o.id} status updated to ${e.target.value}`);
                            loadAll();
                          }}
                          className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 font-bold text-slate-900"
                        >
                          {["PLACED", ...(o.payment_status === "PAID" ? ["PACKED", "DISPATCHED", "DELIVERED"] : []), "CANCELLED"].map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                        <span className="text-sm font-extrabold text-orange-300">₹{o.total_amount} (tax ₹{o.tax_amount} + delivery ₹{o.delivery_fee})</span>
                      </div>
                    </div>
                    {o.shipping_address && (
                      <div className="rounded-xl border border-orange-300/30 bg-[#0d1d3a] px-3 py-2 text-xs text-white">
                        <strong className="text-orange-300">Delivery Address:</strong> {o.shipping_address}
                        {o.gift_note ? ` · Gift Note: "${o.gift_note}"` : ""}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                          {o.items.map((it, idx) => (
                        <span key={idx} className="rounded-lg border border-blue-300/25 bg-[#0d1d3a] px-2.5 py-1 font-semibold text-blue-100">
                          {it.product_name} ({it.unit_label}) × {it.quantity} — {it.fulfillment_status}
                          {it.porter_booking_reference && ` · Porter ${it.porter_booking_reference}`}
                          {it.porter_actual_fare !== undefined && ` · fare ₹${it.porter_actual_fare}`}
                          {it.fulfillment_status === "DELIVERED" && !it.porter_cost_verified && (
                            <button onClick={async () => {
                              if (!token || !window.confirm(`Verify Porter booking, fare, and delivery proof for order #${o.id}?`)) return;
                              await apiFetch(`/api/admin/order-items/${it.order_item_id}/porter-verify`, { method: "PATCH", body: JSON.stringify({ verified: true, approval_reference: `Admin ${user?.id}` }) }, token);
                              await loadAll();
                            }} className="ml-2 rounded bg-amber-500 px-2 py-1 text-[10px] font-bold text-white">Verify Porter expense</button>
                          )}
                          {it.porter_cost_verified && <span className="ml-2 text-emerald-300">Expense verified</span>}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === "catalog" && (
            <div className="space-y-5">
              <form onSubmit={handleAddItem} className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-lg backdrop-blur-2xl space-y-3">
                <h2 className="text-sm font-extrabold text-white">Add New Item Directly</h2>
                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <input required value={newItemName} onChange={(e) => setNewItemName(e.target.value)} placeholder="Item Name" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white" />
                  <select value={newItemCat} onChange={(e) => setNewItemCat(e.target.value)} className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white">
                    <option value="sweets-snacks">Sweets &amp; Snacks</option>
                    <option value="pickles">Pickles</option>
                    <option value="gifts">Gifts</option>
                    <option value="toys">Toys</option>
                  </select>
                  <select value={newItemDist} onChange={(e) => setNewItemDist(e.target.value)} className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white">
                    {distributors.map((d) => (
                      <option key={d.id} value={d.id}>{d.internal_partner_name || d.name}</option>
                    ))}
                  </select>
                  <input type="number" required value={newItemBase} onChange={(e) => setNewItemBase(e.target.value)} placeholder="Base ₹" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white" />
                  <input type="number" required value={newItemSell} onChange={(e) => setNewItemSell(e.target.value)} placeholder="Selling ₹" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white" />
                  <button className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow">Add Item</button>
                </div>
              </form>

              <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-xl backdrop-blur-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-white">Rate Card &amp; Catalog Control ({filteredProducts.length})</h2>
                    <p className="text-xs text-blue-200/80">Edit prices, upload images, toggle stock/live status, or export Excel</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={handleMonthlyCAExport} className="flex items-center gap-1.5 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-bold text-white shadow">
                      <Download className="h-3.5 w-3.5" /> CA Monthly Audit ({auditMonth})
                    </button>
                    <button onClick={handleExportExcel} className="flex items-center gap-1.5 rounded-xl bg-blue-900 px-3.5 py-2 text-xs font-bold text-white shadow">
                      <Download className="h-3.5 w-3.5" /> Export Rate Card
                    </button>
                    <label className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-orange-500 px-3.5 py-2 text-xs font-bold text-white shadow">
                      <FileSpreadsheet className="h-3.5 w-3.5" /> Import Excel
                      <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportExcel(f); }} />
                    </label>
                  </div>
                </div>

                {/* Publish Offer Banner to Storefront */}
                <form onSubmit={handleCreateOffer} className="grid gap-2 rounded-2xl border border-orange-200 bg-orange-50/80 p-3 sm:grid-cols-5">
                  <input required value={offerTitle} onChange={(e) => setOfferTitle(e.target.value)} placeholder="Offer Banner Title (e.g. Diwali 20% Off)" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white sm:col-span-2" />
                  <input value={offerSub} onChange={(e) => setOfferSub(e.target.value)} placeholder="Subtitle (optional)" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white" />
                  <input type="number" required value={offerDisc} onChange={(e) => setOfferDisc(e.target.value)} placeholder="% Off" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white" />
                  <button className="rounded-xl bg-gradient-to-r from-orange-500 to-amber-700 px-3 py-2 text-xs font-bold text-white shadow">Publish Offer</button>
                </form>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-white">
                    <thead>
                      <tr className="border-b border-slate-200 text-blue-200">
                        <th className="py-2 pr-3">Item &amp; Image</th>
                        <th className="py-2 pr-3">Internal Partner</th>
                        <th className="py-2 pr-3">Base ₹</th>
                        <th className="py-2 pr-3">Selling ₹</th>
                        <th className="py-2 pr-3">Stock</th>
                        <th className="py-2">Live / Approval</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredProducts.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2.5">
                              {isVideoMedia(p.promo_image_url) ? (
                                <video src={mediaUrl(p.promo_image_url)} muted loop playsInline className="h-9 w-9 rounded-lg object-cover" />
                              ) : (
                                <img src={mediaUrl(p.promo_image_url)} alt={p.name} className="h-9 w-9 rounded-lg object-cover" />
                              )}
                              <div>
                                <div className="font-bold text-white">{p.name}</div>
                                <label className="cursor-pointer text-[10px] font-bold text-orange-300 hover:underline">
                                  Change Photo / Video
                                  <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleRowImageUpload(p, f); e.currentTarget.value = ""; }} />
                                </label>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-blue-100">{p.internal_partner}</td>
                          <td className="py-2.5 pr-3 font-semibold text-blue-200">₹{p.base_cost}</td>
                          <td className="py-2.5 pr-3">
                            <input
                              type="number"
                              defaultValue={p.selling_price}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (val > 0 && val !== p.selling_price) handleUpdateProduct(p, { selling_price: val });
                              }}
                              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-slate-900"
                            />
                          </td>
                          <td className="py-2.5 pr-3">
                            <button
                              onClick={() => handleUpdateProduct(p, { stock_qty: p.stock_qty > 0 ? 0 : 25 })}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                p.stock_qty > 0 ? "bg-blue-50 text-blue-700" : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              {p.stock_qty > 0 ? `In Stock (${p.stock_qty})` : "Out of Stock"}
                            </button>
                          </td>
                          <td className="py-2.5 flex flex-wrap gap-1.5">
                            <button
                              onClick={() => handleUpdateProduct(p, { is_approved: !p.is_approved })}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                p.is_approved ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {p.is_approved ? "Approved" : "Approve"}
                            </button>
                            <button
                              onClick={() => handleUpdateProduct(p, { is_active: !(p.is_active ?? true) })}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                (p.is_active ?? true) ? "bg-blue-100 text-blue-800" : "bg-slate-600 text-white"
                              }`}
                            >
                              {(p.is_active ?? true) ? "Live" : "Hidden"}
                            </button>
                            <button
                              onClick={() => setEditingProduct({ ...p })}
                              className="inline-flex items-center gap-1 rounded-full bg-orange-500/90 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-600"
                            >
                              <Pencil className="h-3 w-3" /> Modify
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(p)}
                              className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === "distributors" && (
            <div className="space-y-5">
              <section className="grid gap-5 md:grid-cols-3">
                <form onSubmit={handleAddDistributor} className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-lg backdrop-blur-2xl space-y-3">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                    <Plus className="h-4 w-4 text-orange-500" /> Add Distributor
                  </div>
                  <input required value={distName} onChange={(e) => setDistName(e.target.value)} placeholder="Contact Name" className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs" />
                  <input required value={distPartner} onChange={(e) => setDistPartner(e.target.value)} placeholder="Internal Store Name (Hidden)" className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs" />
                  <input type="email" required value={distEmail} onChange={(e) => setDistEmail(e.target.value)} placeholder="Partner Email" className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs" />
                  <input type="password" required value={distPass} onChange={(e) => setDistPass(e.target.value)} placeholder="Password" className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs" />
                  <button className="w-full rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white shadow">Create Distributor</button>
                </form>

                <div className="md:col-span-2 rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-lg backdrop-blur-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                      <Users className="h-4 w-4 text-orange-400" /> All Distributors ({distributors.length})
                    </div>
                  </div>
                  <div className="space-y-2">
                    {distributors.map((d) => (
                      <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#17315e]/85 text-white px-4 py-3 text-xs shadow-sm">
                        <div>
                          <div className="font-bold text-white">
                            {d.deleted_at ? "Deleted Account" : d.name}
                            {!d.deleted_at && d.internal_partner_name && (
                              <span className="text-orange-300"> ({d.internal_partner_name})</span>
                            )}
                          </div>
                          <div className="text-blue-200 text-[11px]">
                            {d.deleted_at ? "Personal details removed" : d.email}
                            {!d.deleted_at && d.phone && (
                              <a href={`tel:${d.phone}`} className="ml-2 font-bold text-orange-300 hover:underline">
                                · {d.phone}
                              </a>
                            )}
                          </div>
                          <div className="text-blue-100 text-[11px] mt-0.5">
                            Settled earnings: ₹{d.total_earned} · Paid: ₹{d.total_paid} · Approved due: ₹{d.pending_balance} · Under review: ₹{d.pending_review ?? 0}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {d.deleted_at ? (
                            <span className="rounded-xl bg-rose-500/20 px-2.5 py-1.5 text-[11px] font-bold text-rose-300">Deleted</span>
                          ) : (
                            <>
                              <button
                                onClick={() => handleToggleUserStatus(d.id, d.is_active ?? true, d.name)}
                                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold ${(d.is_active ?? true) ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"}`}
                              >
                                {(d.is_active ?? true) ? "Active" : "Disabled"}
                              </button>
                              <button
                                onClick={async () => {
                                  if (!token) return;
                                  await apiFetch("/api/ratings/user", { method: "POST", body: JSON.stringify({ target_user_id: d.id, rating: 5, comment: "Reliable partner" }) }, token);
                                  setStatusMsg(`Rated ${d.name} 5★`);
                                }}
                                className="rounded-xl bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-white shadow"
                              >
                                Rate 5★
                              </button>
                              <button
                                onClick={() => handleDeleteUser(d.id, d.name)}
                                className="flex items-center gap-1 rounded-xl bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-lg backdrop-blur-2xl space-y-3">
                <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                  <Users className="h-4 w-4 text-blue-400" /> All Registered Customers ({customers.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-white">
                    <thead>
                      <tr className="border-b border-white/15 text-blue-200">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Email &amp; Phone</th>
                        <th className="py-2 pr-3">Orders</th>
                        <th className="py-2 pr-3">Total Spent</th>
                        <th className="py-2 pr-3">Verified</th>
                        <th className="py-2">Status</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {customers.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-3 font-bold text-white">{c.deleted_at ? "Deleted Account" : c.name}</td>
                          <td className="py-2.5 pr-3 text-blue-200">
                            <div>{c.deleted_at ? "Personal details removed" : c.email}</div>
                            {!c.deleted_at && c.phone && <div className="text-[11px] text-orange-300">{c.phone}</div>}
                          </td>
                          <td className="py-2.5 pr-3 font-bold">{c.order_count}</td>
                          <td className="py-2.5 pr-3 font-bold text-emerald-300">₹{c.total_spent}</td>
                          <td className="py-2.5 pr-3">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${c.is_verified ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>
                              {c.deleted_at ? "Removed" : c.is_verified ? "Verified" : "Pending"}
                            </span>
                          </td>
                          <td className="py-2.5">
                            {c.deleted_at ? (
                              <span className="rounded-full bg-rose-500/25 px-2.5 py-1 text-[10px] font-bold text-rose-200">Deleted</span>
                            ) : (
                              <button
                                onClick={() => handleToggleUserStatus(c.id, c.is_active, c.name)}
                                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${c.is_active ? "bg-blue-500/25 text-blue-200" : "bg-rose-500/25 text-rose-200"}`}
                              >
                                {c.is_active ? "Active" : "Disabled"}
                              </button>
                            )}
                          </td>
                          <td className="py-2.5">
                            {!c.deleted_at && (
                              <button
                                onClick={() => handleDeleteUser(c.id, c.name)}
                                className="flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[10px] font-bold text-white shadow"
                              >
                                <Trash2 className="h-3 w-3" /> Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === "settlements" && (
            <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 p-5 text-white shadow-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold">Daily Distributor Settlements</h2>
                  <p className="mt-1 text-xs text-blue-200">Batches include paid, delivered orders with admin-verified Porter receipts.</p>
                </div>
                <button onClick={handleGenerateSettlements} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white">Generate daily batches</button>
              </div>
              {settlements.length === 0 ? (
                <p className="rounded-xl bg-[#17315e] p-4 text-xs text-blue-100">No settlement batches yet.</p>
              ) : settlements.map((batch) => (
                <article key={batch.id} className="space-y-3 rounded-2xl border border-white/10 bg-[#17315e] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-bold">#{batch.id} · {batch.internal_partner_name || batch.distributor_name} · {batch.business_date}</div>
                      <div className="mt-1 text-xs text-blue-100">Products ₹{batch.product_value.toFixed(2)} · Commission ₹{batch.commission_amount.toFixed(2)} · Porter reimbursement ₹{batch.delivery_reimbursement.toFixed(2)} · Adjustment ₹{batch.approved_adjustments.toFixed(2)} · Deductions ₹{batch.deductions.toFixed(2)}</div>
                      <div className="mt-1 text-sm font-extrabold text-emerald-300">Net payable ₹{batch.net_payable.toFixed(2)} · {batch.status}</div>
                      {(batch.approval_reference || batch.payout_reference) && <div className="mt-1 text-[11px] text-blue-200">Approval: {batch.approval_reference || "—"} · Payout: {batch.payout_reference || "—"}</div>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => handleDownloadSettlement(batch)} className="rounded-lg bg-white/10 px-3 py-2 text-[11px] font-bold">Download statement</button>
                      {batch.status === "PENDING_APPROVAL" && <button onClick={() => handleApproveSettlement(batch)} className="rounded-lg bg-amber-500 px-3 py-2 text-[11px] font-bold">Approve batch</button>}
                      {batch.status === "APPROVED" && <button onClick={() => handlePaySettlement(batch)} className="rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold">Record payout</button>}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="text-blue-200"><tr><th className="p-2">Order / item</th><th className="p-2">Sale</th><th className="p-2">15% commission</th><th className="p-2">85% share</th><th className="p-2">Porter refund</th></tr></thead>
                      <tbody>{batch.items.map((item) => <tr key={item.order_item_id} className="border-t border-white/10"><td className="p-2">#{item.order_id} · {item.product_name}</td><td className="p-2">₹{item.product_value.toFixed(2)}</td><td className="p-2">₹{item.commission_amount.toFixed(2)}</td><td className="p-2">₹{item.distributor_share.toFixed(2)}</td><td className="p-2">₹{item.delivery_reimbursement.toFixed(2)}</td></tr>)}</tbody>
                    </table>
                  </div>
                </article>
              ))}
              <div className="border-t border-white/10 pt-4">
                <h3 className="mb-3 text-sm font-extrabold">Refunds &amp; Reversals</h3>
                <div className="space-y-2">
                  {refunds.length === 0 ? <p className="text-xs text-blue-200">No refund requests.</p> : refunds.map((refund) => (
                    <div key={refund.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#17315e] p-3 text-xs">
                      <span>Order #{refund.order_id} · {refund.customer_name} · ₹{refund.amount} · {refund.reason} · {refund.status}{refund.gateway_reference ? ` · ${refund.gateway_reference}` : ""}</span>
                      {refund.status === "PENDING" && <button onClick={() => handleCompleteRefund(refund)} className="rounded-lg bg-rose-600 px-3 py-2 font-bold">Complete refund</button>}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {tab === "settings" && (
            <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 p-6 text-white shadow-xl backdrop-blur-2xl space-y-5">
              <div>
                <h2 className="text-base font-extrabold">Email (SMTP) &amp; Payment Gateway Configuration</h2>
                <p className="text-xs text-blue-200">Configure password-reset email delivery &amp; checkout payment gateway details.</p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!token) return;
                  await apiFetch("/api/admin/settings", { method: "POST", body: JSON.stringify({ settings: settingsForm }) }, token);
                  setStatusMsg("Email & Payment Gateway settings saved to database!");
                }}
                className="grid gap-4 md:grid-cols-2"
              >
                <div className="space-y-3 rounded-2xl border border-white/15 bg-white/10 p-4">
                  <div className="text-xs font-extrabold text-orange-300 uppercase">Password Reset Email</div>
                  <input value={settingsForm.pg_resend_api_key || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_resend_api_key: e.target.value })} placeholder="Resend API Key (re_...) for password reset links" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.pg_from_email || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_from_email: e.target.value })} placeholder="Sender Email (e.g. BuyMeCart <onboarding@resend.dev>)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.smtp_host || ""} onChange={(e) => setSettingsForm({ ...settingsForm, smtp_host: e.target.value })} placeholder="SMTP Host (optional reference)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.smtp_user || ""} onChange={(e) => setSettingsForm({ ...settingsForm, smtp_user: e.target.value })} placeholder="SMTP Email User" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                </div>
                <div className="space-y-3 rounded-2xl border border-white/15 bg-white/10 p-4">
                  <div className="text-xs font-extrabold text-orange-300 uppercase">Payment Gateway Setup</div>
                  <input value={settingsForm.pg_provider} onChange={(e) => setSettingsForm({ ...settingsForm, pg_provider: e.target.value })} placeholder="Provider (Razorpay / Stripe / UPI)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input type="number" min="0" step="0.01" value={settingsForm.pg_delivery_fee || "55"} onChange={(e) => setSettingsForm({ ...settingsForm, pg_delivery_fee: e.target.value })} placeholder="Admin-configured delivery fee (₹)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input type="number" min="0" max="100" step="0.01" value={settingsForm.pg_tax_rate || "0"} onChange={(e) => setSettingsForm({ ...settingsForm, pg_tax_rate: e.target.value })} placeholder="Configurable tax rate (%)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <select value={settingsForm.pg_mode} onChange={(e) => setSettingsForm({ ...settingsForm, pg_mode: e.target.value })} className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900">
                    <option value="TEST">TEST Mode</option>
                    <option value="LIVE">LIVE Mode</option>
                  </select>
                  <input value={settingsForm.pg_upi_vpa || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_upi_vpa: e.target.value })} placeholder="Merchant UPI VPA" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.pg_key_id || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_key_id: e.target.value })} placeholder="Gateway Key ID" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.pg_bank_name || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_bank_name: e.target.value })} placeholder="Bank Name (e.g. HDFC Bank)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.pg_account_name || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_account_name: e.target.value })} placeholder="Account Holder Name" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={settingsForm.pg_account_no || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_account_no: e.target.value })} placeholder="Bank Account No." className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                    <input value={settingsForm.pg_ifsc || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_ifsc: e.target.value })} placeholder="IFSC Code" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  </div>
                  <input value={settingsForm.pg_gateway_url || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_gateway_url: e.target.value })} placeholder="Bank Payment Portal URL (optional)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.pg_google_client_id || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_google_client_id: e.target.value })} placeholder="Google OAuth Client ID (optional)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  <input value={settingsForm.pg_microsoft_client_id || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_microsoft_client_id: e.target.value })} placeholder="Microsoft OAuth Client ID (optional)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                </div>
                <div className="md:col-span-2 space-y-3 rounded-2xl border border-white/15 bg-white/10 p-4">
                  <div className="text-xs font-extrabold text-orange-300 uppercase">Autonomous AI Support Bot (LLM Mind)</div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <select value={settingsForm.pg_ai_provider || "gemini"} onChange={(e) => setSettingsForm({ ...settingsForm, pg_ai_provider: e.target.value })} className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900">
                      <option value="gemini">Google Gemini (gemini-2.5-flash / pro)</option>
                      <option value="openai">OpenAI (gpt-4.1 / gpt-4o)</option>
                      <option value="anthropic">Anthropic Claude (claude-sonnet-4)</option>
                    </select>
                    <input value={settingsForm.pg_ai_model || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_ai_model: e.target.value })} placeholder="Model ID (e.g. gemini-2.5-flash, gpt-4.1)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                    <input type="password" value={settingsForm.pg_ai_api_key || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_ai_api_key: e.target.value })} placeholder="LLM API Key (optional, falls back to Local Mind)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                  </div>
                  <input value={settingsForm.pg_ai_persona || ""} onChange={(e) => setSettingsForm({ ...settingsForm, pg_ai_persona: e.target.value })} placeholder="Custom AI Persona / Instructions (optional)" className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900" />
                </div>
                <div className="md:col-span-2">
                  <button className="rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 px-6 py-2.5 text-xs font-extrabold text-white shadow-lg">
                    Save Email &amp; Gateway Settings
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      </div>

      {studioTarget && (
        <ImageStudioModal
          file={studioTarget.file}
          onCancel={() => setStudioTarget(null)}
          onConfirm={async (editedFile) => {
            const prod = studioTarget.product;
            setStudioTarget(null);
            await uploadRowMedia(prod, editedFile);
          }}
        />
      )}

      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await handleUpdateProduct(editingProduct, {
                name: editingProduct.name,
                description: editingProduct.description || "",
                category_slug: editingProduct.category_slug,
                unit_label: editingProduct.unit_label,
                base_cost: Number(editingProduct.base_cost),
                selling_price: Number(editingProduct.selling_price),
                stock_qty: Number(editingProduct.stock_qty),
              } as Partial<AdminProduct>);
              setEditingProduct(null);
            }}
            className="w-full max-w-md rounded-3xl border border-orange-300/30 bg-[#0d1f3f] p-5 text-white shadow-2xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
              <h3 className="text-sm font-extrabold">Modify Item #{editingProduct.id}</h3>
              <button type="button" onClick={() => setEditingProduct(null)} className="rounded-lg bg-white/10 p-1 hover:bg-white/20">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input required value={editingProduct.name} onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })} placeholder="Item Name" className="w-full rounded-xl bg-white px-3 py-2 text-slate-900" />
            <textarea rows={2} value={editingProduct.description || ""} onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })} placeholder="Description" className="w-full rounded-xl bg-white px-3 py-2 text-slate-900" />
            <div className="grid grid-cols-2 gap-2">
              <select value={editingProduct.category_slug} onChange={(e) => setEditingProduct({ ...editingProduct, category_slug: e.target.value })} className="rounded-xl bg-white px-3 py-2 text-slate-900">
                <option value="sweets-snacks">Sweets &amp; Snacks</option>
                <option value="pickles">Pickles</option>
                <option value="gifts">Gifts</option>
                <option value="toys">Toys</option>
              </select>
              <input required value={editingProduct.unit_label} onChange={(e) => setEditingProduct({ ...editingProduct, unit_label: e.target.value })} placeholder="Unit (e.g. 500g)" className="rounded-xl bg-white px-3 py-2 text-slate-900" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" required value={editingProduct.base_cost} onChange={(e) => setEditingProduct({ ...editingProduct, base_cost: Number(e.target.value) })} placeholder="Base ₹" className="rounded-xl bg-white px-3 py-2 text-slate-900" />
              <input type="number" required value={editingProduct.selling_price} onChange={(e) => setEditingProduct({ ...editingProduct, selling_price: Number(e.target.value) })} placeholder="Sell ₹" className="rounded-xl bg-white px-3 py-2 text-slate-900" />
              <input type="number" required value={editingProduct.stock_qty} onChange={(e) => setEditingProduct({ ...editingProduct, stock_qty: Number(e.target.value) })} placeholder="Stock" className="rounded-xl bg-white px-3 py-2 text-slate-900" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingProduct(null)} className="rounded-xl bg-white/10 px-4 py-2 font-bold">Cancel</button>
              <button type="submit" className="rounded-xl bg-orange-500 px-4 py-2 font-extrabold text-white shadow">Save Changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
