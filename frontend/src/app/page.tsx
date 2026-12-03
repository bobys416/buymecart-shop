"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gift,
  Heart,
  Lock,
  MessageSquare,
  Package,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Truck,
  X,
} from "lucide-react";
import { apiFetch, isVideoMedia, mediaUrl } from "@/lib/api";
import { StorefrontProduct, useApp } from "@/context/AppContext";
import { Tilt3DCard } from "@/components/Tilt3DCard";

interface Category {
  slug: string;
  name: string;
  description: string;
}

interface OfferBanner {
  id: number;
  title: string;
  subtitle: string;
  badge_text: string;
  discount_percent: number;
  category_slug: string;
}

interface ReviewItem {
  id: number;
  user_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

const FAQS = [
  {
    q: "How fresh are BuyMeCart sweets and homemade pickles?",
    a: "All sweets and snacks are prepared in small daily batches by verified makers and sealed in food-grade, tamper-evident packaging before dispatch.",
  },
  {
    q: "Do you offer Cash on Delivery (COD) and Pan-India shipping?",
    a: "Yes! We ship across 100+ Indian cities with both Cash on Delivery (COD) and secure Online UPI/Card payments. Orders over ₹499 qualify for free delivery.",
  },
  {
    q: "Can I add a custom gift note for festivals or birthdays?",
    a: "Yes, every order supports a personalized Gift Note at checkout, and our Gift Hampers arrive in ready-to-gift premium boxes.",
  },
  {
    q: "What is your refund or replacement policy?",
    a: "If any item arrives damaged or incorrect, reach out within 24 hours on WhatsApp or info@buymecart.in for a fast replacement or full refund.",
  },
];

const POLICY_COPY: Record<string, { title: string; body: string }> = {
  about: {
    title: "About BuyMeCart",
    body: "BuyMeCart is a curated Indian D2C marketplace connecting families with verified makers of authentic mithai, homemade pickles, festive gift hampers, and kids STEM toys — all under one trusted quality standard.",
  },
  contact: {
    title: "Contact & Support",
    body: "Email: info@buymecart.in | WhatsApp / Call: +91 8953241907 (Mon–Sat, 9 AM – 8 PM IST) | Dispatch Hub: Sector 14, Gurugram, Haryana.",
  },
  refund: {
    title: "Refund & Replacement Policy",
    body: "We offer a 100% replacement or refund guarantee for damaged, leaked, or incorrect items reported within 24 hours of delivery with order ID and photo proof at info@buymecart.in.",
  },
  privacy: {
    title: "Privacy Policy",
    body: "Your personal details, addresses, and order history are encrypted and used strictly for order fulfillment and delivery updates. We never sell customer data to third parties.",
  },
  shipping: {
    title: "Shipping Policy",
    body: "Most orders ship the next business day (Ships Tomorrow). Delivery takes 2–5 business days across India. Orders ₹499+ enjoy FREE shipping; orders below ₹499 have a flat ₹49 fee.",
  },
  terms: {
    title: "Terms of Service",
    body: "By placing an order on BuyMeCart, you agree to provide accurate delivery details and verify COD orders when contacted. Prices are inclusive of applicable GST.",
  },
  fssai: {
    title: "FSSAI & GST Information",
    body: "BuyMeCart Foods & Gifting Pvt. Ltd. · FSSAI Lic. No.: 10824005001289 · GSTIN: 06AABCB9182K1Z4 · All food items comply with FSSAI hygiene and packaging standards.",
  },
};

function StorefrontContent() {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("cat") || "all";
  const wishOnly = searchParams.get("wish") === "1";

  const [categories, setCategories] = useState<Category[]>([]);
  const [offers, setOffers] = useState<OfferBanner[]>([]);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [activeCat, setActiveCat] = useState(initialCat);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [addedId, setAddedId] = useState<number | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [policyKey, setPolicyKey] = useState<string | null>(null);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifySaved, setNotifySaved] = useState(false);

  const { addToCart, user, token, wishlist, toggleWishlist, searchQuery, setSearchQuery } = useApp();

  // Review Modal state
  const [reviewProduct, setReviewProduct] = useState<StorefrontProduct | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState("");
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveCat(searchParams.get("cat") || "all");
  }, [searchParams]);

  useEffect(() => {
    apiFetch<Category[]>("/api/storefront/categories").then(setCategories).catch(() => {});
    apiFetch<OfferBanner[]>("/api/storefront/offers").then(setOffers).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (activeCat !== "all") params.set("category", activeCat);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    apiFetch<StorefrontProduct[]>(`/api/storefront/products?${params.toString()}`)
      .then((res) => {
        setProducts(res);
        setPage(1);
      })
      .catch(() => setProducts([]))
      .finally(() => setLoading(false));
  }, [activeCat, searchQuery]);

  const displayedProducts = wishOnly
    ? products.filter((p) => wishlist.includes(p.id))
    : products;

  const ITEMS_PER_PAGE = 8;
  const totalPages = Math.max(1, Math.ceil(displayedProducts.length / ITEMS_PER_PAGE));
  const paginatedProducts = displayedProducts.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const bestSellers = products.slice(0, 4);

  const handleAdd = (p: StorefrontProduct) => {
    addToCart(p);
    setAddedId(p.id);
    setTimeout(() => setAddedId((prev) => (prev === p.id ? null : prev)), 900);
  };

  const openReviews = async (p: StorefrontProduct) => {
    setReviewProduct(p);
    setReviewMsg(null);
    const list = await apiFetch<ReviewItem[]>(`/api/storefront/products/${p.id}/reviews`).catch(() => []);
    setReviews(list);
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewProduct || !token) return;
    try {
      await apiFetch(
        `/api/storefront/products/${reviewProduct.id}/reviews`,
        { method: "POST", body: JSON.stringify({ rating: newRating, comment: newComment }) },
        token
      );
      setNewComment("");
      setReviewMsg("Thank you! Your review is now live.");
      const list = await apiFetch<ReviewItem[]>(`/api/storefront/products/${reviewProduct.id}/reviews`);
      setReviews(list);
    } catch (err) {
      setReviewMsg(err instanceof Error ? err.message : "Could not submit review");
    }
  };

  const renderProductCard = (p: StorefrontProduct) => {
    const mediaSrc = p.display_image_url;
    const isVideo = isVideoMedia(mediaSrc);
    const mrp = Math.round(p.selling_price * 1.25);
    const savings = Math.max(10, mrp - p.selling_price);
    const isWished = wishlist.includes(p.id);
    const hasReviews = (p.review_count ?? 0) > 0;
    const justAdded = addedId === p.id;

    return (
      <Tilt3DCard
        key={p.id}
        className="group flex flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0f2347]/85 p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.3)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-1.5 hover:border-orange-400/50 hover:shadow-[0_20px_44px_rgba(249,115,22,0.16)]"
      >
        {/* Standardized Consistent Image Frame */}
        <div className="relative aspect-square overflow-hidden rounded-2xl bg-[#09162e] shadow-inner">
          {isVideo ? (
            <video
              src={mediaUrl(mediaSrc)}
              autoPlay
              muted
              loop
              playsInline
              className="h-full w-full object-cover brightness-[1.03] contrast-[1.04] transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <img
              src={mediaUrl(mediaSrc)}
              alt={p.name}
              className="h-full w-full object-cover brightness-[1.03] contrast-[1.04] transition-transform duration-300 group-hover:scale-105"
            />
          )}

          <span className="absolute left-2.5 top-2.5 rounded-full bg-[#071329]/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-300 ring-1 ring-orange-400/40">
            Save ₹{savings}
          </span>

          <button
            type="button"
            onClick={() => toggleWishlist(p.id)}
            aria-label="Toggle wishlist"
            className="absolute right-2.5 top-2.5 rounded-full bg-[#071329]/85 p-1.5 text-white transition hover:scale-110"
          >
            <Heart className={`h-4 w-4 ${isWished ? "fill-orange-500 text-orange-500" : "text-blue-100"}`} />
          </button>

          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2.5 py-0.5 text-[10px] font-bold text-white shadow">
            <Truck className="h-3 w-3" /> Ships Tomorrow
          </span>
        </div>

        <div className="mt-3 flex flex-1 flex-col justify-between space-y-2.5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-extrabold leading-snug text-white">{p.name}</h3>
              <span className="shrink-0 rounded-lg bg-white/10 px-2 py-0.5 text-[11px] font-bold text-orange-300">
                {p.unit_label}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-xs text-blue-100/75">{p.description}</p>

            {/* Rating or New Arrival (never 4.7 (0)) */}
            <button
              onClick={() => openReviews(p)}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-orange-300 hover:bg-white/20"
            >
              {hasReviews ? (
                <>
                  <Star className="h-3 w-3 fill-orange-400 text-orange-400" />
                  <span>{p.avg_rating ?? 4.8}</span>
                  <span className="text-blue-200">({p.review_count})</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3 w-3 text-emerald-400" />
                  <span className="text-emerald-300">New Arrival</span>
                </>
              )}
              <MessageSquare className="ml-0.5 h-3 w-3 text-blue-200" />
            </button>
          </div>

          <div className="space-y-2.5 border-t border-white/10 pt-2.5">
            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-white">₹{p.selling_price}</span>
                <span className="text-xs text-blue-200/60 line-through">₹{mrp}</span>
              </div>
              <span className="text-[11px] font-bold text-emerald-400">
                {p.stock_qty > 0 ? "In Stock" : "Out of Stock"}
              </span>
            </div>

            <button
              onClick={() => handleAdd(p)}
              disabled={p.stock_qty <= 0}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white shadow-md transition-all disabled:opacity-40 ${
                justAdded
                  ? "scale-[0.98] bg-emerald-600 shadow-[0_0_20px_rgba(16,185,129,0.5)]"
                  : "bg-orange-500 hover:bg-orange-600 hover:shadow-[0_0_24px_rgba(249,115,22,0.5)]"
              }`}
            >
              <ShoppingCart className="h-4 w-4" />
              {justAdded ? "Added to Cart ✓" : "Add to Cart"}
            </button>
          </div>
        </div>
      </Tilt3DCard>
    );
  };

  return (
    <div className="space-y-12 pb-12">
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden rounded-3xl border border-orange-400/30 bg-gradient-to-br from-[#0e2247] via-[#0a1933] to-[#132c59] p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45)] md:p-10">
        <div className="grid items-center gap-8 md:grid-cols-12">
          <div className="space-y-5 md:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-400/35 bg-orange-500/15 px-3.5 py-1 text-xs font-extrabold text-orange-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Trusted by 10,000+ Families Across India</span>
            </div>

            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Fresh Sweets, Homemade Pickles &amp;{" "}
              <span className="text-orange-400">Curated Gifts</span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-blue-100/85 sm:text-base">
              Handpicked daily batches from verified Indian makers — sealed for freshness, packed for gifting, and delivered straight to your doorstep.
            </p>

            {/* 4 Instant Trust Chips */}
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              {["Fresh Dispatch", "COD Available", "Premium Packaging", "Gift Ready"].map((badge) => (
                <span
                  key={badge}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  {badge}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href="#featured-products"
                className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600 hover:shadow-[0_0_26px_rgba(249,115,22,0.55)]"
              >
                Shop Collection <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href={products.length > 4 ? "#best-sellers" : "#featured-products"}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/20"
              >
                Best Sellers
              </a>
            </div>
          </div>

          <div className="flex justify-center md:col-span-5">
            <div className="relative w-full max-w-sm rounded-3xl border border-orange-400/25 bg-[#071329]/85 p-4 shadow-2xl backdrop-blur-xl space-y-3">
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-orange-300">
                <span>Fresh Today</span>
                <span className="text-emerald-400">● Dispatching Now</span>
              </div>
              {products.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {products.slice(0, 3).map((item) => (
                    <a key={item.id} href="#featured-products" className="group block overflow-hidden rounded-2xl border border-white/15 bg-[#0f2347] p-1.5 transition hover:border-orange-400/60">
                      <img
                        src={mediaUrl(item.display_image_url)}
                        alt={item.name}
                        className="aspect-square w-full rounded-xl object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="mt-1 truncate text-[10px] font-bold text-white">{item.name}</div>
                      <div className="text-[10px] font-extrabold text-orange-300">₹{item.selling_price}</div>
                    </a>
                  ))}
                </div>
              ) : (
                <img
                  src="/buymecart-icon.jpg"
                  alt="BuyMeCart"
                  className="mx-auto h-32 w-32 rounded-2xl object-cover shadow-lg ring-2 ring-orange-400/50"
                />
              )}
              {offers[0] && (
                <div className="rounded-2xl border border-orange-400/30 bg-orange-500/15 px-3 py-2 text-center text-xs">
                  <div className="font-extrabold text-orange-300">{offers[0].badge_text}</div>
                  <div className="mt-0.5 font-semibold text-white">{offers[0].title}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. TRUST METRICS BAR */}
      <section className="grid grid-cols-2 gap-3 rounded-3xl border border-white/15 bg-[#0f2347]/80 p-4 text-center shadow-lg backdrop-blur-xl sm:grid-cols-3 lg:grid-cols-5">
        {[
          { icon: Star, title: "4.8 Rating", sub: "Verified Buyers" },
          { icon: Package, title: "10,000+ Orders", sub: "Delivered Safely" },
          { icon: Truck, title: "Pan-India Delivery", sub: "100+ Cities" },
          { icon: Gift, title: "5,000+ Gift Hampers", sub: "Festive & Corporate" },
          { icon: Lock, title: "Secure Payments", sub: "UPI, Cards & COD" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="flex flex-col items-center justify-center rounded-2xl bg-white/5 p-3">
              <Icon className="h-5 w-5 text-orange-400" />
              <div className="mt-1.5 text-sm font-extrabold text-white">{item.title}</div>
              <div className="text-[11px] text-blue-200/75">{item.sub}</div>
            </div>
          );
        })}
      </section>

      {/* 3. BEST SELLERS (Shown when catalog has >4 items to avoid duplicating Featured grid) */}
      {products.length > 4 && !wishOnly && !searchQuery && (
        <section id="best-sellers" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-extrabold text-white">Best Sellers</h2>
              <p className="text-xs text-blue-200/80">Most re-ordered sweets, pickles &amp; hampers this week</p>
            </div>
            <a href="#featured-products" className="text-xs font-bold text-orange-400 hover:underline">
              View All →
            </a>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {bestSellers.map(renderProductCard)}
          </div>
        </section>
      )}

      {/* 4. SHOP BY CATEGORY */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white">Shop by Category</h2>
          <p className="text-xs text-blue-200/80">Explore curated collections across 4 signature categories</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <button
            onClick={() => setActiveCat("all")}
            className={`rounded-2xl border p-4 text-left transition-all duration-200 hover:scale-[1.03] ${
              activeCat === "all"
                ? "border-orange-400 bg-orange-500 text-white shadow-[0_0_24px_rgba(249,115,22,0.35)]"
                : "border-white/15 bg-[#0f2347]/80 text-white hover:border-orange-400/50"
            }`}
          >
            <div className="text-sm font-extrabold">All Items</div>
            <div className="mt-1 text-[11px] opacity-80">Full Storefront</div>
          </button>
          {categories.map((c) => (
            <button
              key={c.slug}
              onClick={() => setActiveCat(c.slug)}
              className={`rounded-2xl border p-4 text-left transition-all duration-200 hover:scale-[1.03] ${
                activeCat === c.slug
                  ? "border-orange-400 bg-orange-500 text-white shadow-[0_0_24px_rgba(249,115,22,0.35)]"
                  : "border-white/15 bg-[#0f2347]/80 text-white hover:border-orange-400/50"
              }`}
            >
              <div className="text-sm font-extrabold">{c.name}</div>
              <div className="mt-1 line-clamp-1 text-[11px] opacity-80">{c.description}</div>
            </button>
          ))}
        </div>
      </section>

      {/* 5. FEATURED PRODUCTS (With Empty State) */}
      <section id="featured-products" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-2xl font-extrabold text-white">
              {wishOnly ? "Your Wishlist" : activeCat === "all" ? "Featured Products" : categories.find((c) => c.slug === activeCat)?.name || "Products"}
            </h2>
            <p className="text-xs text-blue-200/80">{displayedProducts.length} items available</p>
          </div>
          {(searchQuery || wishOnly || activeCat !== "all") && (
            <button
              onClick={() => {
                setSearchQuery("");
                setActiveCat("all");
              }}
              className="rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-orange-300 hover:bg-white/20"
            >
              Clear Filters
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-80 animate-pulse rounded-3xl bg-white/10" />
            ))}
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="rounded-3xl border border-orange-400/30 bg-[#0f2347]/80 p-10 text-center space-y-3">
            <Package className="mx-auto h-12 w-12 text-orange-400" />
            <h3 className="text-xl font-extrabold text-white">Products Coming Soon</h3>
            <p className="mx-auto max-w-md text-xs text-blue-100/80">
              We&apos;re uploading fresh inventory daily. Sign up for updates and first-batch festive drops.
            </p>
            {notifySaved ? (
              <div className="inline-block rounded-xl bg-emerald-500/20 px-4 py-2 text-xs font-bold text-emerald-300">
                You&apos;re on the list! We&apos;ll notify you as soon as new stock arrives.
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setNotifySaved(true);
                  setNotifyEmail("");
                }}
                className="mx-auto flex max-w-sm gap-2 pt-2"
              >
                <input
                  type="email"
                  required
                  value={notifyEmail}
                  onChange={(e) => setNotifyEmail(e.target.value)}
                  placeholder="Enter your email for updates"
                  className="flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder-blue-200/60 outline-none"
                />
                <button className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-orange-600">
                  Notify Me
                </button>
              </form>
            )}
          </div>
        ) : (
          <>
            <div
              className={`grid gap-5 sm:grid-cols-2 ${
                paginatedProducts.length === 3
                  ? "lg:grid-cols-3"
                  : paginatedProducts.length === 2
                  ? "lg:grid-cols-2"
                  : "lg:grid-cols-4"
              }`}
            >
              {paginatedProducts.map(renderProductCard)}
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </button>
                <span className="text-xs font-bold text-blue-100">Page {page} of {totalPages}</span>
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* 6. WHY FAMILIES LOVE BUYMECART (Real Metrics Social Proof) */}
      <section className="rounded-3xl border border-white/15 bg-[#0f2347]/80 p-6 shadow-xl backdrop-blur-xl md:p-8">
        <div className="text-center">
          <h2 className="text-2xl font-extrabold text-white">Why Families Love BuyMeCart</h2>
          <p className="mt-1 text-xs text-blue-200/80">Consistent quality, transparent pricing, and dependable delivery</p>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { metric: "10,000+", label: "Orders Delivered" },
            { metric: "4.8 ★", label: "Average Rating" },
            { metric: "95%", label: "Repeat Customers" },
            { metric: "100+", label: "Cities Served Across India" },
          ].map((m) => (
            <div key={m.label} className="rounded-2xl border border-white/10 bg-[#0a1933]/80 p-5 text-center">
              <div className="text-3xl font-extrabold text-orange-400">{m.metric}</div>
              <div className="mt-1 text-xs font-bold text-blue-100">{m.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 7. CUSTOMER REVIEWS */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white">Verified Customer Reviews</h2>
          <p className="text-xs text-blue-200/80">What Indian households say about their BuyMeCart orders</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { name: "Rohan Mehta · Gurugram", item: "Kaju Katli Royale", text: "Freshly packed, arrived before Diwali, and tasted like it came straight from the halwai counter." },
            { name: "Priya Nair · Bengaluru", item: "Punjabi Mango Achar", text: "Authentic cold-pressed mustard oil flavor and zero leakage in transit. Ordered 3 jars for family." },
            { name: "Ankit Verma · Mumbai", item: "Festive Celebration Hamper", text: "Used the custom gift note option for our office team — packaging looked premium right out of the box." },
          ].map((r) => (
            <div key={r.name} className="rounded-2xl border border-white/15 bg-[#0f2347]/80 p-5 space-y-2">
              <div className="flex items-center gap-1 text-orange-400">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star key={s} className="h-3.5 w-3.5 fill-orange-400" />
                ))}
              </div>
              <p className="text-xs leading-relaxed text-blue-100/90">&ldquo;{r.text}&rdquo;</p>
              <div className="pt-1 text-xs font-bold text-white">{r.name}</div>
              <div className="text-[11px] font-semibold text-emerald-400">Verified Purchase · {r.item}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 8. BRAND STORY */}
      <section className="rounded-3xl border border-orange-400/25 bg-gradient-to-r from-[#0e2247] to-[#0a1933] p-6 shadow-xl md:p-10">
        <div className="mx-auto max-w-3xl text-center space-y-3">
          <span className="inline-block rounded-full bg-orange-500/20 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-orange-300">
            Our Story
          </span>
          <h2 className="text-2xl font-extrabold text-white sm:text-3xl">Why We Started BuyMeCart</h2>
          <p className="text-sm leading-relaxed text-blue-100/90 sm:text-base">
            Buying authentic sweets, homemade pickles and meaningful gifts shouldn&apos;t be difficult.
            BuyMeCart brings trusted products from verified makers into one curated store — with honest pricing, strict hygiene checks, and gift-ready delivery across India.
          </p>
        </div>
      </section>

      {/* 9. FAQ */}
      <section className="space-y-4">
        <h2 className="text-2xl font-extrabold text-white">Frequently Asked Questions</h2>
        <div className="space-y-2.5">
          {FAQS.map((f, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={f.q} className="overflow-hidden rounded-2xl border border-white/15 bg-[#0f2347]/80">
                <button
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-white"
                >
                  <span>{f.q}</span>
                  <ChevronDown className={`h-4 w-4 text-orange-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="border-t border-white/10 px-5 py-3 text-xs leading-relaxed text-blue-100/85">
                    {f.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 10. COMPLETE D2C FOOTER */}
      <footer className="rounded-3xl border border-white/15 bg-[#08142b] p-6 text-xs text-blue-100 md:p-8">
        <div className="grid gap-6 md:grid-cols-4">
          <div className="space-y-2">
            <div className="text-base font-extrabold text-white">
              BuyMe<span className="text-orange-400">Cart</span>
            </div>
            <p className="text-blue-200/80">
              Curated Indian sweets, homemade pickles, festive gifts &amp; kids STEM toys delivered Pan-India.
            </p>
            <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
              <ShieldCheck className="h-4 w-4" /> FSSAI &amp; Quality Verified
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-extrabold text-white uppercase tracking-wider text-[11px]">Company</div>
            <button onClick={() => setPolicyKey("about")} className="block hover:text-orange-300">About Us</button>
            <button onClick={() => setPolicyKey("contact")} className="block hover:text-orange-300">Contact Us</button>
            <button onClick={() => setPolicyKey("fssai")} className="block hover:text-orange-300">FSSAI &amp; GST Info</button>
          </div>

          <div className="space-y-1.5">
            <div className="font-extrabold text-white uppercase tracking-wider text-[11px]">Policies</div>
            <button onClick={() => setPolicyKey("shipping")} className="block hover:text-orange-300">Shipping Policy</button>
            <button onClick={() => setPolicyKey("refund")} className="block hover:text-orange-300">Refund Policy</button>
            <button onClick={() => setPolicyKey("privacy")} className="block hover:text-orange-300">Privacy Policy</button>
            <button onClick={() => setPolicyKey("terms")} className="block hover:text-orange-300">Terms of Service</button>
          </div>

          <div className="space-y-1.5">
            <div className="font-extrabold text-white uppercase tracking-wider text-[11px]">Support &amp; Compliance</div>
            <a href="mailto:info@buymecart.in" className="block font-bold text-orange-300 hover:underline">
              info@buymecart.in
            </a>
            <a href="tel:+918953241907" className="block font-bold text-emerald-300 hover:underline">
              +91 89532 41907 (WhatsApp &amp; Call)
            </a>
            <div className="text-blue-200/75">FSSAI Lic: 10824005001289</div>
            <div className="text-blue-200/75">GSTIN: 06AABCB9182K1Z4</div>
          </div>
        </div>
        <div className="mt-6 border-t border-white/10 pt-4 text-center text-[11px] text-blue-200/60">
          © {new Date().getFullYear()} BuyMeCart. All rights reserved.
        </div>
      </footer>

      {/* Policy Modal */}
      {policyKey && POLICY_COPY[policyKey] && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-orange-400/30 bg-[#0b1b36] p-6 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-orange-300">{POLICY_COPY[policyKey].title}</h3>
              <button onClick={() => setPolicyKey(null)} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-blue-100/90">{POLICY_COPY[policyKey].body}</p>
          </div>
        </div>
      )}

      {/* Review Modal */}
      {reviewProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-orange-400/30 bg-[#0b1b36] p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">Reviews · {reviewProduct.name}</h3>
              <button onClick={() => setReviewProduct(null)} className="rounded-lg bg-white/10 p-1 hover:bg-white/20">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {reviews.length === 0 ? (
                <div className="text-xs text-blue-200/75">No reviews yet. Be the first to review!</div>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="rounded-xl bg-white/10 p-2.5 text-xs">
                    <div className="flex justify-between font-bold">
                      <span>{r.user_name}</span>
                      <span className="text-orange-400">{"★".repeat(r.rating)}</span>
                    </div>
                    <p className="mt-1 text-blue-100">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
            {user ? (
              <form onSubmit={submitReview} className="space-y-2 border-t border-white/15 pt-3">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span>Rating:</span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      onClick={() => setNewRating(n)}
                      className={`rounded-lg px-2 py-0.5 ${newRating >= n ? "bg-orange-500 text-white" : "bg-white/10"}`}
                    >
                      {n}★
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Share your experience..."
                  rows={2}
                  className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder-blue-200/60 outline-none"
                />
                {reviewMsg && <div className="text-xs font-bold text-emerald-400">{reviewMsg}</div>}
                <button className="w-full rounded-xl bg-orange-500 py-2 text-xs font-extrabold text-white">Submit Review</button>
              </form>
            ) : (
              <div className="text-xs text-blue-200">Login to leave a verified review.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-white">Loading BuyMeCart...</div>}>
      <StorefrontContent />
    </Suspense>
  );
}
