"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  CheckCircle2,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { apiFetch, isVideoMedia, mediaUrl } from "@/lib/api";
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

interface GeneratedMedia {
  raw_image_url: string;
  promo_image_url: string;
  promo_gif_url: string;
}

interface DistProduct {
  id: number;
  name: string;
  description?: string;
  category_slug: string;
  base_cost: number;
  selling_price: number;
  unit_label: string;
  stock_qty: number;
  units_sold: number;
  promo_image_url: string;
  promo_gif_url: string;
  is_approved: boolean;
  is_active?: boolean;
}

interface DistOrderItem {
  order_item_id: number;
  order_id: number;
  product_name: string;
  unit_label: string;
  quantity: number;
  unit_price: number;
  earning: number;
  base_cost: number;
  fulfillment_status: string;
  porter_booking_reference?: string | null;
  porter_quoted_fare?: number | null;
  porter_actual_fare?: number | null;
  porter_cost_verified?: boolean;
  delivery_proof_url?: string | null;
  customer_name?: string;
  customer_phone?: string | null;
  customer_email?: string;
  shipping_address?: string;
  gift_note?: string | null;
  payment_method?: string;
  payment_status?: string;
}

interface PayoutSummary {
  total_earned: number;
  total_paid: number;
  pending_balance: number;
  pending_review?: number;
  history: { id: number; amount: number; status: string; reference_note: string; created_at: string }[];
}

type PartnerTab = "dashboard" | "add" | "catalog" | "orders" | "payouts";

export default function DistributorPage() {
  const { user, token, authReady, setSession, logout } = useApp();
  const [tab, setTab] = useState<PartnerTab>("dashboard");
  const [products, setProducts] = useState<DistProduct[]>([]);
  const [orders, setOrders] = useState<DistOrderItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutSummary | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "ordered" | "untracked">("all");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Auth state
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [pName, setPName] = useState("");
  const [pEmail, setPEmail] = useState("");
  const [pPartner, setPPartner] = useState("");
  const [pPass, setPPass] = useState("");
  const [pErr, setPErr] = useState<string | null>(null);
  const [pInfo, setPInfo] = useState<string | null>(null);
  const [pBusy, setPBusy] = useState(false);
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<TwoFactorChallenge | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");

  // Listing form + automated media state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [categorySlug, setCategorySlug] = useState("sweets-snacks");
  const [baseCost, setBaseCost] = useState("180");
  const [unitLabel, setUnitLabel] = useState("500g");
  const [stockQty, setStockQty] = useState("30");
  const [media, setMedia] = useState<GeneratedMedia | null>(null);
  const [selectedMedia, setSelectedMedia] = useState<"promo_image" | "promo_gif" | "raw">("promo_image");
  const [studioTarget, setStudioTarget] = useState<{ file: File; product?: DistProduct } | null>(null);
  const [editingProduct, setEditingProduct] = useState<DistProduct | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [offerTitle, setOfferTitle] = useState("");
  const [offerDisc, setOfferDisc] = useState("15");

  const loadData = async () => {
    if (!token) return;
    const [p, o, pay, al] = await Promise.all([
      apiFetch<DistProduct[]>("/api/distributor/products", {}, token),
      apiFetch<DistOrderItem[]>("/api/distributor/orders", {}, token),
      apiFetch<PayoutSummary>("/api/distributor/payouts", {}, token),
      apiFetch<{ unread_count: number; alerts: AlertItem[] }>("/api/distributor/alerts", {}, token),
    ]);
    setProducts(p);
    setOrders(o);
    setPayouts(pay);
    setAlerts(al.alerts);
    setUnreadAlerts(al.unread_count);
  };

  useEffect(() => {
    if (authReady && token && (user?.role === "distributor" || user?.role === "admin")) {
      loadData().catch(() => {});
      const timer = setInterval(() => loadData().catch(() => {}), 5000);
      return () => clearInterval(timer);
    }
  }, [authReady, token, user]);

  const uploadMediaFile = async (file: File, targetProduct?: DistProduct) => {
    if (!token) return;
    setUploading(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("title", targetProduct?.name || name || "BuyMeCart Special");
      form.append("category_slug", targetProduct?.category_slug || categorySlug);
      form.append("price_label", `₹${targetProduct ? targetProduct.selling_price : Math.round(Number(baseCost || 200) * 1.25)}`);
      const res = await apiFetch<GeneratedMedia>("/api/distributor/upload-media", { method: "POST", body: form }, token);
      if (targetProduct) {
        await handleUpdatePriceOrStock(targetProduct, { promo_image_url: res.promo_image_url });
      } else {
        setMedia(res);
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handlePhotoUpload = async (file: File) => {
    if (file.type.startsWith("image/")) {
      setStudioTarget({ file });
      return;
    }
    await uploadMediaFile(file);
  };

  const handleSubmitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !media) return;
    setSubmitting(true);
    setMsg(null);
    try {
      await apiFetch(
        "/api/distributor/products",
        {
          method: "POST",
          body: JSON.stringify({
            name,
            description,
            category_slug: categorySlug,
            base_cost: Number(baseCost),
            unit_label: unitLabel,
            stock_qty: Number(stockQty),
            raw_image_url: media.raw_image_url,
            promo_image_url: media.promo_image_url,
            promo_gif_url: media.promo_gif_url,
            selected_media_type: selectedMedia,
          }),
        },
        token
      );
      setName("");
      setDescription("");
      setMedia(null);
      setMsg("Item submitted! Admin approval ke baad BuyMeCart storefront par live hoga.");
      await loadData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Submit failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePriceOrStock = async (
    p: DistProduct,
    patch: {
      name?: string;
      description?: string;
      category_slug?: string;
      unit_label?: string;
      base_cost?: number;
      stock_qty?: number;
      promo_image_url?: string;
      is_active?: boolean;
    }
  ) => {
    if (!token) return;
    await apiFetch(`/api/distributor/products/${p.id}`, { method: "PATCH", body: JSON.stringify(patch) }, token);
    setMsg(`Updated "${p.name}"`);
    await loadData();
  };

  const handleDeleteProduct = async (p: DistProduct) => {
    if (!token) return;
    if (!window.confirm(`Delete "${p.name}" from your catalog?`)) return;
    await apiFetch(`/api/distributor/products/${p.id}`, { method: "DELETE" }, token);
    setMsg(`Deleted "${p.name}"`);
    await loadData();
  };

  const handleRowImageUpload = async (p: DistProduct, file: File) => {
    if (file.type.startsWith("image/")) {
      setStudioTarget({ file, product: p });
      return;
    }
    await uploadMediaFile(file, p);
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
          subtitle: "Partner Special Deal",
          badge_text: "PARTNER OFFER",
          discount_percent: Number(offerDisc),
          category_slug: "all",
        }),
      },
      token
    );
    setOfferTitle("");
    setMsg("Offer banner published to BuyMeCart Storefront!");
  };

  const handleDeliveryUpdate = async (order: DistOrderItem) => {
    if (!token) return;
    const nextByStatus: Record<string, string> = {
      PENDING: "PROCESSING",
      PROCESSING: "READY_FOR_PICKUP",
      READY_FOR_PICKUP: "OUT_FOR_DELIVERY",
      OUT_FOR_DELIVERY: "DELIVERED",
    };
    const fulfillment_status = nextByStatus[order.fulfillment_status];
    if (!fulfillment_status) return;
    const body: Record<string, unknown> = { fulfillment_status };
    if (fulfillment_status === "READY_FOR_PICKUP") {
      body.porter_booking_reference = window.prompt("Porter booking reference:")?.trim();
      if (!body.porter_booking_reference) return;
      const quoted = Number(window.prompt("Porter quoted fare (₹):"));
      if (!Number.isFinite(quoted) || quoted < 0) return;
      body.porter_quoted_fare = quoted;
    }
    if (fulfillment_status === "DELIVERED") {
      const actual = Number(window.prompt("Actual Porter fare paid (₹):"));
      if (!Number.isFinite(actual) || actual < 0) return;
      body.porter_actual_fare = actual;
      body.delivery_proof_url = window.prompt("Delivery proof image URL:")?.trim();
      if (!body.delivery_proof_url) return;
    }
    await apiFetch(`/api/distributor/orders/${order.order_item_id}/delivery`, { method: "PATCH", body: JSON.stringify(body) }, token);
    await loadData();
  };

  if (!authReady) {
    return <div className="flex min-h-screen items-center justify-center bg-[#eaf1fc] text-sm font-semibold text-blue-200">Loading Partner Portal...</div>;
  }

  if (!user || (user.role !== "distributor" && user.role !== "admin")) {
    const handlePartnerAuth = async (e: React.FormEvent) => {
      e.preventDefault();
      setPErr(null);
      setPInfo(null);
      setPBusy(true);
      try {
        if (authTab === "login") {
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
              email: pEmail,
              password: pPass,
            }),
          });
          if (res.role && res.role !== "distributor" && res.role !== "admin") {
            setPErr("This portal is for Distributor Partners only.");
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
          if (res.user.role !== "distributor" && res.user.role !== "admin") {
            setPErr("This portal is for Distributor Partners only.");
            return;
          }
          setSession(res.access_token, res.user);
        } else {
          await apiFetch("/api/auth/register", {
            method: "POST",
            body: JSON.stringify({
              name: pName,
              email: pEmail,
              password: pPass,
              role: "distributor",
              internal_partner_name: pPartner || pName,
            }),
          });
          setAuthTab("login");
          setPInfo("Partner account created. Sign in now to set up authenticator verification.");
        }
      } catch (err) {
        setPErr(err instanceof Error ? err.message : "Authentication failed");
      } finally {
        setPBusy(false);
      }
    };

    const submitTwoFactor = async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (!twoFactorChallenge) return;
      setPErr(null);
      setPBusy(true);
      try {
        const res = await apiFetch<{ access_token: string; user: UserProfile }>(
          "/api/auth/2fa/verify",
          { method: "POST", body: JSON.stringify({ code: twoFactorCode }) },
          twoFactorChallenge.token
        );
        if (res.user.role !== "distributor" && res.user.role !== "admin") {
          throw new Error("This portal is for Distributor Partners only.");
        }
        setSession(res.access_token, res.user);
      } catch (err) {
        setPErr(err instanceof Error ? err.message : "Two-factor verification failed");
      } finally {
        setPBusy(false);
      }
    };

    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#e7effd] via-[#f4f7fe] to-[#e3ecfb] p-4">
        <div className="w-full max-w-md rounded-3xl border border-white bg-[#10254b]/85 text-white p-8 shadow-[0_24px_60px_rgba(37,99,235,0.12)] backdrop-blur-2xl space-y-5">
          <div className="text-center space-y-1">
            <img src="/buymecart-icon.jpg" alt="Partner" className="mx-auto h-14 w-14 rounded-2xl shadow-md" />
            <h1 className="pt-2 text-xl font-extrabold text-white">BuyMeCart Partner Central</h1>
            <p className="text-xs text-blue-200/80">Isolated Supplier Dashboard · Manage items, promo GIFs &amp; payouts</p>
          </div>
          {!twoFactorChallenge && <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
            <button type="button" onClick={() => setAuthTab("login")} className={`rounded-xl py-2 text-xs font-bold ${authTab === "login" ? "bg-blue-600 text-white shadow" : "text-blue-200"}`}>
              Partner Login
            </button>
            <button type="button" onClick={() => setAuthTab("register")} className={`rounded-xl py-2 text-xs font-bold ${authTab === "register" ? "bg-orange-500 text-white shadow" : "text-blue-200"}`}>
              Register Partner
            </button>
          </div>}
          {pErr && <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{pErr}</div>}
          {pInfo && <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">{pInfo}</div>}
          {twoFactorChallenge ? (
            <TwoFactorPrompt
              challenge={twoFactorChallenge}
              code={twoFactorCode}
              busy={pBusy}
              onCodeChange={setTwoFactorCode}
              onSubmit={submitTwoFactor}
              onCancel={() => {
                setTwoFactorChallenge(null);
                setTwoFactorCode("");
                setPErr(null);
              }}
            />
          ) : (
          <form onSubmit={handlePartnerAuth} className="space-y-3">
            {authTab === "register" && (
              <>
                <input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Contact Person Name" className="w-full rounded-2xl border border-slate-200 bg-white text-slate-900 px-4 py-3 text-sm text-slate-900 outline-none" />
                <input required value={pPartner} onChange={(e) => setPPartner(e.target.value)} placeholder="Internal Store Name (Hidden from buyers)" className="w-full rounded-2xl border border-orange-200 bg-orange-50/50 px-4 py-3 text-sm text-slate-900 outline-none" />
              </>
            )}
            <input type="email" required value={pEmail} onChange={(e) => setPEmail(e.target.value)} placeholder="Partner Email" className="w-full rounded-2xl border border-slate-200 bg-white text-slate-900 px-4 py-3 text-sm text-slate-900 outline-none" />
            <input type="password" required minLength={6} value={pPass} onChange={(e) => setPPass(e.target.value)} placeholder="Password" className="w-full rounded-2xl border border-slate-200 bg-white text-slate-900 px-4 py-3 text-sm text-slate-900 outline-none" />
            <button type="submit" disabled={pBusy} className="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 py-3 text-sm font-extrabold text-white shadow-lg">
              {pBusy ? "Please wait..." : authTab === "login" ? "Login to Partner Central" : "Register & Enter Portal"}
            </button>
          </form>
          )}
        </div>
      </div>
    );
  }

  const orderedItems = products.filter((p) => p.units_sold > 0);
  const notOrderedItems = products.filter((p) => p.units_sold === 0);
  const orderedPct = products.length ? Math.round((orderedItems.length / products.length) * 100) : 0;

  const filteredProducts = products.filter((p) => {
    const matches = p.name.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matches) return false;
    if (filterStatus === "ordered") return p.units_sold > 0;
    if (filterStatus === "untracked") return p.units_sold === 0;
    return true;
  });

  const NAV: { id: PartnerTab; label: string; icon: any; badge?: number }[] = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "add", label: "Add Item + Media", icon: PackagePlus },
    { id: "catalog", label: "My Items & Prices", icon: Tag, badge: products.length },
    { id: "orders", label: "Orders & Fulfillment", icon: ShoppingBag, badge: orders.length },
    { id: "payouts", label: "Payments & Payouts", icon: Wallet },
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
                <img src="/buymecart-icon.jpg" alt="Partner" className="h-9 w-9 min-h-9 min-w-9 shrink-0 rounded-xl object-cover shadow-sm" />
                {!sidebarCollapsed && (
                  <div className="truncate">
                    <div className="text-sm font-extrabold text-white">BuyMeCart</div>
                    <div className="text-[11px] font-semibold text-orange-400">Partner Central</div>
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
                <div className="text-xs font-extrabold text-white">Image &amp; Video Studio</div>
                <p className="mt-1 text-[11px] text-blue-200">Upload your own product photo (with background cutout &amp; adjust) or video.</p>
                <button onClick={() => setTab("add")} className="mt-2.5 w-full rounded-xl bg-orange-500 py-1.5 text-[11px] font-bold text-white shadow hover:bg-orange-600">
                  Upload Media →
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
                  <div className="truncate text-[10px] text-orange-300">Verified Partner</div>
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
                placeholder="Search your products..."
                className="w-full rounded-2xl border border-slate-200/80 bg-[#17315e]/85 text-white py-2 pl-10 pr-4 text-xs text-slate-900 outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={async () => {
                  if (token && unreadAlerts > 0) {
                    await apiFetch("/api/distributor/alerts/mark-read", { method: "POST" }, token);
                    loadData();
                  }
                }}
                className="relative rounded-2xl border border-white bg-[#17315e]/85 text-white p-2.5 text-blue-100 shadow-sm hover:bg-white"
              >
                <Bell className="h-4 w-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadAlerts}
                  </span>
                )}
              </button>
              <button
                onClick={() => setTab("add")}
                className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110"
              >
                <Plus className="h-4 w-4" /> Create Listing
              </button>
            </div>
          </header>

          {msg && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/90 px-4 py-2.5 text-xs font-bold text-blue-900">
              {msg}
            </div>
          )}

          {tab === "dashboard" && (
            <>
              <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-[0_14px_40px_rgba(37,99,235,0.07)] backdrop-blur-2xl space-y-4">
                <div>
                  <h1 className="text-2xl font-extrabold text-white">Good Day, {user.name.split(" ")[0]} 👋</h1>
                  <p className="text-xs text-blue-200/80">Here&apos;s your live product, order &amp; payout summary on BuyMeCart.</p>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">My Products</div>
                    <div className="mt-1 text-2xl font-extrabold text-white">{products.length}</div>
                    <div className="mt-1 text-[11px] font-bold text-emerald-600">{orderedItems.length} Ordered</div>
                  </div>
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">Not Ordered Yet</div>
                    <div className="mt-1 text-2xl font-extrabold text-white">{notOrderedItems.length}</div>
                    <div className="mt-1 text-[11px] font-bold text-orange-600">Needs Promo</div>
                  </div>
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">Total Earned</div>
                    <div className="mt-1 text-2xl font-extrabold text-white">₹{payouts?.total_earned ?? 0}</div>
                    <div className="mt-1 text-[11px] font-bold text-blue-600">Paid: ₹{payouts?.total_paid ?? 0}</div>
                  </div>
                  <div className="rounded-2xl border border-white bg-[#17315e]/85 text-white p-4 shadow-sm">
                    <div className="text-xs font-semibold text-blue-200/80">Pending Payout</div>
                    <div className="mt-1 text-2xl font-extrabold text-emerald-700">₹{payouts?.pending_balance ?? 0}</div>
                    <div className="mt-1 text-[11px] font-bold text-blue-200/80">Next Settlement</div>
                  </div>
                </div>
              </section>

              <div className="grid gap-5 xl:grid-cols-12">
                <div className="space-y-5 xl:col-span-8">
                  <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold text-white">My Product Listings</h2>
                      <div className="flex gap-1.5">
                        {(["all", "ordered", "untracked"] as const).map((f) => (
                          <button
                            key={f}
                            onClick={() => setFilterStatus(f)}
                            className={`rounded-full px-3 py-1 text-[11px] font-bold capitalize ${
                              filterStatus === f ? "bg-blue-600 text-white" : "bg-slate-100 text-blue-200"
                            }`}
                          >
                            {f === "all" ? `All (${products.length})` : f === "ordered" ? `Ordered (${orderedItems.length})` : `Not Ordered (${notOrderedItems.length})`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-white">
                        <thead>
                          <tr className="border-b border-slate-100 text-blue-200/80">
                            <th className="py-2 pr-3">Product</th>
                            <th className="py-2 pr-3">Base ₹</th>
                            <th className="py-2 pr-3">Sold</th>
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
                                    <div className="text-[10px] text-blue-200/80">{p.unit_label}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 font-bold">₹{p.base_cost}</td>
                              <td className="py-2.5 pr-3 font-bold text-blue-700">{p.units_sold}</td>
                              <td className="py-2.5">
                                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${p.is_approved ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                                  {p.is_approved ? "Active" : "Pending"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="grid gap-5 md:grid-cols-2">
                    <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-3">
                      <h3 className="text-sm font-extrabold text-white">Ordered vs. Not Ordered</h3>
                      <div className="flex items-center gap-5">
                        <svg viewBox="0 0 36 36" className="h-24 w-24 shrink-0">
                          <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#e2e8f0" strokeWidth="3.8" />
                          <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#f97316" strokeWidth="3.8" strokeDasharray={`${orderedPct}, 100`} />
                          <text x="18" y="20.5" textAnchor="middle" className="fill-slate-900 text-[7px] font-extrabold">{products.length}</text>
                        </svg>
                        <div className="space-y-1.5 text-xs">
                          <div className="font-semibold text-blue-100">Ordered: {orderedItems.length} ({orderedPct}%)</div>
                          <div className="font-semibold text-blue-200/80">Not Ordered: {notOrderedItems.length}</div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-white">Multi-Channel Alerts</h3>
                        <Activity className="h-4 w-4 text-orange-500" />
                      </div>
                      <div className="space-y-2 max-h-36 overflow-y-auto">
                        {alerts.length === 0 ? (
                          <div className="text-xs text-blue-200/80">No alerts yet.</div>
                        ) : (
                          alerts.slice(0, 4).map((a) => (
                            <div key={a.id} className="flex items-center justify-between rounded-xl bg-[#17315e]/85 text-white px-3 py-2 text-[11px]">
                              <span className="truncate font-semibold text-slate-800">{a.message}</span>
                              <span className="ml-2 shrink-0 rounded-md bg-orange-50 px-1.5 py-0.5 font-bold text-orange-700">{a.channel}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-5 xl:col-span-4">
                  <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-2.5">
                    <h3 className="text-sm font-extrabold text-white">Quick Actions</h3>
                    <button onClick={() => setTab("add")} className="flex w-full items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-blue-50">
                      <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-orange-500" /> Add Item + Photo / Video</span>
                      <span>›</span>
                    </button>
                    <button onClick={() => setTab("catalog")} className="flex w-full items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-blue-50">
                      <span className="flex items-center gap-2"><Tag className="h-4 w-4 text-blue-600" /> Update Prices &amp; Stock</span>
                      <span>›</span>
                    </button>
                    <button onClick={() => setTab("orders")} className="flex w-full items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-blue-50">
                      <span className="flex items-center gap-2"><ShoppingBag className="h-4 w-4 text-indigo-600" /> Fulfillment Queue</span>
                      <span>›</span>
                    </button>
                    <button onClick={() => setTab("payouts")} className="flex w-full items-center justify-between rounded-2xl bg-[#17315e]/85 text-white p-3 text-left text-xs font-bold text-slate-800 shadow-sm hover:bg-emerald-50">
                      <span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-emerald-600" /> View Payments</span>
                      <span>›</span>
                    </button>
                  </div>

                  <div className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 text-white p-5 shadow-sm backdrop-blur-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-white">Earnings Trend</h3>
                      <TrendingUp className="h-4 w-4 text-emerald-600" />
                    </div>
                    <div className="text-2xl font-extrabold text-white">₹{payouts?.total_earned ?? 0}</div>
                    <svg viewBox="0 0 220 60" className="w-full h-16">
                      <path d="M0 48 Q 50 40, 90 32 T 150 22 T 220 10" fill="none" stroke="#f97316" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === "add" && (
            <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-6 shadow-xl backdrop-blur-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-orange-500" />
                  <h2 className="text-lg font-extrabold text-white">List Item + Upload Photo / Video</h2>
                </div>
                <span className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-200">
                  Use your own photo or a licensed image (no watermarks).
                </span>
              </div>
              <form onSubmit={handleSubmitProduct} className="grid gap-4 md:grid-cols-2">
                <div className="space-y-3">
                  <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Item Name (e.g. Motichoor Ladoo)" className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2.5 text-sm text-slate-900 outline-none" />
                  <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description..." rows={2} className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm text-slate-900 outline-none" />
                  <div className="grid grid-cols-3 gap-2">
                    <select value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)} className="rounded-xl border border-slate-300 bg-white text-slate-900 px-2.5 py-2 text-xs font-semibold text-slate-900 outline-none">
                      <option value="sweets-snacks">Sweets &amp; Snacks</option>
                      <option value="pickles">Pickles</option>
                      <option value="gifts">Gifts</option>
                      <option value="toys">Toys</option>
                    </select>
                    <input type="number" required value={baseCost} onChange={(e) => setBaseCost(e.target.value)} placeholder="Base ₹" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-slate-900 outline-none" />
                    <input required value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="Unit (500g)" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-slate-900 outline-none" />
                  </div>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/60 p-5 text-center transition hover:bg-blue-50">
                    <ImagePlus className="h-7 w-7 text-blue-700" />
                    <span className="mt-1.5 text-xs font-bold text-blue-900">
                      {uploading ? "Uploading Media..." : "Upload Product Photo (with Adjust & Cutout) or Video"}
                    </span>
                    <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(f); e.currentTarget.value = ""; }} />
                  </label>
                </div>
                <div className="space-y-3">
                  {media ? (
                    <>
                      <div className="text-xs font-bold text-blue-100">Uploaded Product Media Preview:</div>
                      <div className="overflow-hidden rounded-2xl border-2 border-orange-400/60 bg-slate-900/50 p-2">
                        {isVideoMedia(media.promo_image_url) ? (
                          <video src={mediaUrl(media.promo_image_url)} controls muted loop playsInline className="aspect-video w-full rounded-xl object-cover" />
                        ) : (
                          <img src={mediaUrl(media.promo_image_url)} alt="Product preview" className="mx-auto aspect-square max-h-60 rounded-xl object-contain" />
                        )}
                      </div>
                      <button type="submit" disabled={submitting} className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 py-3 text-sm font-extrabold text-white shadow-lg">
                        {submitting ? "Submitting..." : "Submit Item to BuyMeCart"}
                      </button>
                    </>
                  ) : (
                    <div className="flex h-full min-h-48 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-blue-900/80">
                      Photo select karte hi Adjust &amp; Background Cutout Studio khulega, ya seedha Video upload karein.
                    </div>
                  )}
                </div>
              </form>
            </section>
          )}

          {tab === "catalog" && (
            <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-xl backdrop-blur-2xl space-y-4">
              <h2 className="text-base font-extrabold text-white">My Items, Images &amp; Price Updates ({filteredProducts.length})</h2>
              <form onSubmit={handleCreateOffer} className="grid gap-2 rounded-2xl border border-orange-200 bg-orange-50/80 p-3 sm:grid-cols-4">
                <input required value={offerTitle} onChange={(e) => setOfferTitle(e.target.value)} placeholder="Publish Partner Offer Banner (e.g. Weekend 15% Off)" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white sm:col-span-2" />
                <input type="number" required value={offerDisc} onChange={(e) => setOfferDisc(e.target.value)} placeholder="% Off" className="rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs text-white" />
                <button className="rounded-xl bg-gradient-to-r from-orange-500 to-amber-700 px-3 py-2 text-xs font-bold text-white shadow">Publish Offer</button>
              </form>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-white">
                  <thead>
                    <tr className="border-b border-slate-200 text-blue-200">
                      <th className="py-2 pr-3">Item &amp; Image</th>
                      <th className="py-2 pr-3">Unit</th>
                      <th className="py-2 pr-3">Base Cost ₹</th>
                      <th className="py-2 pr-3">Stock</th>
                      <th className="py-2 pr-3">Orders</th>
                      <th className="py-2">Live / Status</th>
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
                              <div className="font-bold">{p.name}</div>
                              <label className="cursor-pointer text-[10px] font-bold text-orange-300 hover:underline">
                                Upload Photo / Video
                                <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleRowImageUpload(p, f); e.currentTarget.value = ""; }} />
                              </label>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-blue-200">{p.unit_label}</td>
                        <td className="py-2.5 pr-3">
                          <input
                            type="number"
                            defaultValue={p.base_cost}
                            onBlur={(e) => {
                              const val = Number(e.target.value);
                              if (val > 0 && val !== p.base_cost) handleUpdatePriceOrStock(p, { base_cost: val });
                            }}
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-slate-900"
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              defaultValue={p.stock_qty}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (val >= 0 && val !== p.stock_qty) handleUpdatePriceOrStock(p, { stock_qty: val });
                              }}
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-slate-900"
                            />
                            <button
                              onClick={() => handleUpdatePriceOrStock(p, { stock_qty: p.stock_qty > 0 ? 0 : 25 })}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                p.stock_qty > 0 ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              {p.stock_qty > 0 ? "In Stock" : "Out of Stock"}
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-emerald-300">{p.units_sold > 0 ? `${p.units_sold} sold` : "0"}</td>
                        <td className="py-2.5 flex flex-wrap gap-1.5">
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${p.is_approved ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                            {p.is_approved ? "Approved" : "Pending"}
                          </span>
                          <button
                            onClick={() => handleUpdatePriceOrStock(p, { is_active: !(p.is_active ?? true) })}
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              (p.is_active ?? true) ? "bg-blue-100 text-blue-800" : "bg-slate-600 text-white"
                            }`}
                          >
                            {(p.is_active ?? true) ? "Live" : "Hidden"}
                          </button>
                          <button
                            onClick={() => setEditingProduct({ ...p })}
                            className="inline-flex items-center gap-1 rounded-full bg-orange-500/90 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-orange-600"
                          >
                            <Pencil className="h-3 w-3" /> Modify
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(p)}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-rose-700"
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
          )}

          {tab === "orders" && (
            <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-xl backdrop-blur-2xl space-y-3">
              <h2 className="text-base font-extrabold text-white">Fulfillment Queue ({orders.length})</h2>
              <div className="space-y-3">
                {orders.map((o) => (
                  <div key={o.order_item_id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#17315e]/90 text-white p-4 text-xs shadow-sm">
                    <div className="space-y-1">
                      <div className="font-extrabold text-white">
                        Order #{o.order_id} · {o.product_name} ({o.unit_label}) × {o.quantity}
                      </div>
                      <div className="text-blue-200">
                        Potential payout (85%, after paid delivery): <strong>₹{o.earning}</strong>
                        {o.payment_method ? ` · ${o.payment_method} (${o.payment_status})` : ""}
                      </div>
                      <div className="rounded-xl border border-orange-300/30 bg-[#0d1d3a] px-3 py-2 text-[11px] text-white space-y-0.5">
                        <div>
                          <strong className="text-orange-300">Customer:</strong> {o.customer_name || "Customer"}{" "}
                          {o.customer_phone && (
                            <a href={`tel:${o.customer_phone}`} className="ml-1 font-bold text-orange-300 hover:underline">
                              ({o.customer_phone})
                            </a>
                          )}
                          {o.customer_email && <span className="ml-1 text-blue-200">· {o.customer_email}</span>}
                        </div>
                        {o.shipping_address && (
                          <div>
                            <strong className="text-orange-300">Address:</strong> {o.shipping_address}
                          </div>
                        )}
                        {o.gift_note && (
                          <div className="text-amber-300">
                            <strong>Gift Note:</strong> {o.gift_note}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="space-y-2 text-right">
                      <div className="text-[11px] font-bold text-blue-100">Delivery: {o.fulfillment_status}</div>
                      {o.porter_booking_reference && <div className="text-[10px] text-blue-200">Porter ref {o.porter_booking_reference} · quote ₹{o.porter_quoted_fare ?? 0}</div>}
                      {o.porter_actual_fare !== null && o.porter_actual_fare !== undefined && <div className="text-[10px] text-blue-200">Actual fare ₹{o.porter_actual_fare} · {o.porter_cost_verified ? "Expense verified" : "Awaiting admin expense review"}</div>}
                      {o.delivery_proof_url && <a href={o.delivery_proof_url} target="_blank" rel="noreferrer" className="block text-[10px] text-orange-300 underline">View delivery proof</a>}
                      {!["DELIVERED", "DELIVERY_FAILED"].includes(o.fulfillment_status) && o.payment_status === "PAID" && (
                        <button onClick={() => handleDeliveryUpdate(o)} className="rounded-xl bg-orange-500 px-3.5 py-2 text-[11px] font-bold text-white shadow hover:bg-orange-600">
                          {o.fulfillment_status === "PENDING" ? "Start processing" : o.fulfillment_status === "PROCESSING" ? "Book Porter / ready" : o.fulfillment_status === "READY_FOR_PICKUP" ? "Out for delivery" : "Mark delivered + proof"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === "payouts" && (
            <section className="rounded-3xl border border-orange-300/25 bg-[#10254b]/85 text-white p-5 shadow-xl backdrop-blur-2xl space-y-4">
              <div className="flex items-center gap-2 text-base font-extrabold text-white">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" /> Payments &amp; Payout History
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <div className="text-xs text-blue-200/80">Total Earned</div>
                  <div className="text-xl font-extrabold text-blue-950">₹{payouts?.total_earned ?? 0}</div>
                </div>
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <div className="text-xs text-blue-200/80">Total Paid</div>
                  <div className="text-xl font-extrabold text-emerald-700">₹{payouts?.total_paid ?? 0}</div>
                </div>
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <div className="text-xs text-blue-200/80">Approved Due</div>
                  <div className="text-xl font-extrabold text-orange-600">₹{payouts?.pending_balance ?? 0}</div>
                </div>
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <div className="text-xs text-blue-200/80">Under Review</div>
                  <div className="text-xl font-extrabold text-amber-600">₹{payouts?.pending_review ?? 0}</div>
                </div>
              </div>
              <div className="space-y-2">
                {payouts?.history.map((h) => (
                  <div key={h.id} className="flex justify-between rounded-xl bg-white text-slate-900 px-4 py-2.5 text-xs shadow-sm">
                    <span className="font-bold text-slate-800">{h.reference_note}</span>
                    <span className="font-extrabold text-emerald-700">₹{h.amount} ({h.status})</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {studioTarget && (
        <ImageStudioModal
          file={studioTarget.file}
          onCancel={() => setStudioTarget(null)}
          onConfirm={async (editedFile) => {
            const target = studioTarget.product;
            setStudioTarget(null);
            await uploadMediaFile(editedFile, target);
          }}
        />
      )}

      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await handleUpdatePriceOrStock(editingProduct, {
                name: editingProduct.name,
                description: editingProduct.description || "",
                category_slug: editingProduct.category_slug,
                unit_label: editingProduct.unit_label,
                base_cost: Number(editingProduct.base_cost),
                stock_qty: Number(editingProduct.stock_qty),
              });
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
            <div className="grid grid-cols-2 gap-2">
              <input type="number" required value={editingProduct.base_cost} onChange={(e) => setEditingProduct({ ...editingProduct, base_cost: Number(e.target.value) })} placeholder="Base Cost ₹" className="rounded-xl bg-white px-3 py-2 text-slate-900" />
              <input type="number" required value={editingProduct.stock_qty} onChange={(e) => setEditingProduct({ ...editingProduct, stock_qty: Number(e.target.value) })} placeholder="Stock Qty" className="rounded-xl bg-white px-3 py-2 text-slate-900" />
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
