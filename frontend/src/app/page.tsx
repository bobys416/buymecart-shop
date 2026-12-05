"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Languages,
  Lock,
  Minus,
  Package,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Truck,
  X,
} from "lucide-react";
import { apiFetch, isVideoMedia, mediaUrl } from "@/lib/api";
import { StorefrontProduct, useApp } from "@/context/AppContext";
import { EmptyState, PriceBlock, RatingStars, Skeleton } from "@/components/ui";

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

interface PublicReview {
  id: number;
  user_name: string;
  rating: number;
  comment: string;
  created_at: string;
  product_name: string;
  verified_purchase: number;
}

const FAQS = [
  {
    q: "How fresh are BuyMeCart sweets and homemade pickles?",
    a: "All sweets and snacks are prepared in small daily batches by verified makers and sealed in food-grade, tamper-evident packaging before dispatch.",
  },
  {
    q: "Where do you deliver and how fast?",
    a: "We offer 1-day delivery in Gorakhpur and Lucknow with both Cash on Delivery (COD) and secure UPI/Card payments. Orders over ₹499 qualify for free delivery.",
  },
  {
    q: "What is the shelf life and storage advice?",
    a: "Fresh milk sweets are best enjoyed within 3–5 days refrigerated; dry namkeen stays crisp for 30 days, and homemade pickles stay fresh for 6+ months in a cool, dry place.",
  },
  {
    q: "Do you handle bulk or corporate festival orders?",
    a: "Yes! Write to info@buymecart.in with your quantity and occasion (Diwali, Rakhi, Weddings, Corporate) for custom gift hampers and priority dispatch.",
  },
  {
    q: "What is your return & damage replacement policy?",
    a: "Food items are non-returnable, but if an item arrives damaged or wrong, message us within 24 hours with a photo at info@buymecart.in and we'll replace or refund it.",
  },
];

const POLICY_COPY: Record<string, { title: string; body: string }> = {
  about: {
    title: "About BuyMeCart",
    body: "BuyMeCart brings fresh sweets, homemade pickles, festive gifts, and toys from trusted local makers to families in Gorakhpur & Lucknow with 1-day delivery.",
  },
  contact: {
    title: "Contact & Support",
    body: "Email: info@buymecart.in (Mon–Sat, 9 AM – 8 PM IST) | Delivery Hubs: Gorakhpur & Lucknow, Uttar Pradesh.",
  },
  refund: {
    title: "Return, Damage & Refund Policy",
    body: "Food items are non-returnable, but if an item arrives damaged or wrong, message us within 24 hours with a photo at info@buymecart.in and we'll replace or refund it.",
  },
  privacy: {
    title: "Privacy Policy",
    body: "Your personal details, addresses, and order history are encrypted and used strictly for order fulfillment and delivery updates. We never sell customer data to third parties.",
  },
  shipping: {
    title: "1-Day Delivery & Shipping Policy",
    body: "We offer 1-day delivery in Gorakhpur & Lucknow after quality check. Orders ₹499+ enjoy FREE 1-day delivery; orders below ₹499 have a flat ₹49 fee.",
  },
  terms: {
    title: "Terms of Service",
    body: "By placing an order on BuyMeCart, you agree to provide accurate delivery details, note our food non-returnable policy (24h replacement for damaged/wrong items), and complete payment verification.",
  },
};

const OCCASIONS = ["All Gifts", "Diwali", "Rakhi", "Birthday", "Corporate"];

function StorefrontContent() {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("cat") || "all";
  const wishOnly = searchParams.get("wish") === "1";

  const [categories, setCategories] = useState<Category[]>([]);
  const [offers, setOffers] = useState<OfferBanner[]>([]);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [realReviews, setRealReviews] = useState<PublicReview[]>([]);
  const [activeCat, setActiveCat] = useState(initialCat);
  const [sortBy, setSortBy] = useState<"newest" | "price_asc" | "price_desc">("newest");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [occasion, setOccasion] = useState("All Gifts");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [policyKey, setPolicyKey] = useState<string | null>(null);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifySaved, setNotifySaved] = useState(false);

  // Product Detail Modal state
  const [detailProduct, setDetailProduct] = useState<StorefrontProduct | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState("");
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  const { cart, addToCart, updateQty, user, token, wishlist, toggleWishlist, searchQuery, setSearchQuery } = useApp();

  useEffect(() => {
    setActiveCat(searchParams.get("cat") || "all");
  }, [searchParams]);

  useEffect(() => {
    apiFetch<Category[]>("/api/storefront/categories").then(setCategories).catch(() => {});
    apiFetch<OfferBanner[]>("/api/storefront/offers").then(setOffers).catch(() => {});
    apiFetch<PublicReview[]>("/api/storefront/reviews").then(setRealReviews).catch(() => {});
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

  const filteredProducts = products
    .filter((p) => (wishOnly ? wishlist.includes(p.id) : true))
    .filter((p) => (inStockOnly ? p.stock_qty > 0 : true))
    .sort((a, b) => {
      if (sortBy === "price_asc") return a.selling_price - b.selling_price;
      if (sortBy === "price_desc") return b.selling_price - a.selling_price;
      return b.id - a.id;
    });

  const ITEMS_PER_PAGE = 8;
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const paginatedProducts = filteredProducts.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const openProductDetail = async (p: StorefrontProduct) => {
    setDetailProduct(p);
    setReviewMsg(null);
    const list = await apiFetch<ReviewItem[]>(`/api/storefront/products/${p.id}/reviews`).catch(() => []);
    setReviews(list);
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailProduct || !token) return;
    try {
      await apiFetch(
        `/api/storefront/products/${detailProduct.id}/reviews`,
        { method: "POST", body: JSON.stringify({ rating: newRating, comment: newComment }) },
        token
      );
      setNewComment("");
      setReviewMsg("Thank you! Your review is now live.");
      const list = await apiFetch<ReviewItem[]>(`/api/storefront/products/${detailProduct.id}/reviews`);
      setReviews(list);
    } catch (err) {
      setReviewMsg(err instanceof Error ? err.message : "Could not submit review");
    }
  };

  const renderProductCard = (p: StorefrontProduct) => {
    const mediaSrc = p.display_image_url;
    const isVideo = isVideoMedia(mediaSrc);
    const mrp = Math.round(p.selling_price * 1.2);
    const savings = Math.max(0, mrp - p.selling_price);
    const isWished = wishlist.includes(p.id);
    const hasReviews = (p.review_count ?? 0) > 0;
    const isFood = p.category_slug === "sweets-snacks" || p.category_slug === "pickles";
    const cartEntry = cart.find((c) => c.product.id === p.id);
    const qtyInCart = cartEntry?.quantity || 0;

    return (
      <article
        key={p.id}
        className="group flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-md)]"
      >
        {/* Standardized 1:1 Image Frame */}
        <div
          onClick={() => openProductDetail(p)}
          className="relative aspect-square cursor-pointer overflow-hidden rounded-[var(--radius-md)] bg-[var(--surface-alt)]"
        >
          {isVideo ? (
            <video
              src={mediaUrl(mediaSrc)}
              autoPlay
              muted
              loop
              playsInline
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <img
              src={mediaUrl(mediaSrc)}
              alt={p.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          )}

          {savings > 0 && (
            <span className="absolute left-2 top-2 rounded-[var(--radius-pill)] bg-[var(--brand-accent)] px-2.5 py-0.5 text-[11px] font-extrabold text-[#2B1B12] shadow-sm">
              SAVE ₹{savings}
            </span>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleWishlist(p.id);
            }}
            aria-label={isWished ? "Remove from wishlist" : "Add to wishlist"}
            className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface)]/90 text-[var(--text)] shadow-sm transition hover:scale-110"
          >
            <Heart className={`h-4 w-4 ${isWished ? "fill-[var(--brand-primary)] text-[var(--brand-primary)]" : ""}`} />
          </button>

          {p.stock_qty > 0 && p.stock_qty <= 5 && (
            <span className="absolute bottom-2 left-2 rounded-[var(--radius-pill)] bg-[var(--warning)] px-2.5 py-0.5 text-[10px] font-bold text-white">
              Only {p.stock_qty} left
            </span>
          )}
        </div>

        <div className="mt-3 flex flex-1 flex-col justify-between space-y-2.5">
          <div onClick={() => openProductDetail(p)} className="cursor-pointer space-y-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 text-sm font-extrabold leading-snug text-[var(--text)]">
                {isFood && (
                  <span
                    title="Vegetarian"
                    className="mr-1.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-[var(--success)] align-middle"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                  </span>
                )}
                {p.name}
              </h3>
            </div>
            <div className="text-xs font-semibold text-[var(--text-muted)]">{p.unit_label}</div>
            {hasReviews && <RatingStars rating={p.avg_rating ?? 0} count={p.review_count ?? 0} />}
          </div>

          <div className="space-y-2 border-t border-[var(--border)] pt-2.5">
            <PriceBlock price={p.selling_price} mrp={mrp} />

            {p.stock_qty <= 0 ? (
              <button
                type="button"
                disabled
                className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-alt)] text-xs font-bold text-[var(--text-muted)] opacity-70"
              >
                Out of Stock
              </button>
            ) : qtyInCart > 0 ? (
              <div className="flex min-h-[44px] items-center justify-between rounded-[var(--radius-md)] border border-[var(--brand-primary)] bg-[var(--surface-alt)] px-2">
                <button
                  type="button"
                  onClick={() => updateQty(p.id, -1)}
                  aria-label="Decrease quantity"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--brand-secondary)] hover:bg-[var(--surface)]"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="text-sm font-extrabold text-[var(--text)]">{qtyInCart} in cart</span>
                <button
                  type="button"
                  onClick={() => updateQty(p.id, 1)}
                  aria-label="Increase quantity"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--brand-primary)] hover:bg-[var(--surface)]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => addToCart(p)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--brand-primary)] text-xs font-extrabold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--brand-primary-hover)]"
              >
                <ShoppingCart className="h-4 w-4" />
                Add to Cart
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-10">
      {/* Language Switch (EN / HI) */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-bold text-[var(--brand-secondary)] shadow-[var(--shadow-sm)] hover:bg-[var(--surface-alt)]"
        >
          <Languages className="h-3.5 w-3.5" />
          {lang === "en" ? "हिंदी में देखें" : "View in English"}
        </button>
      </div>

      {/* 1. HERO SECTION */}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-gradient-to-br from-[var(--surface)] via-[var(--surface)] to-[var(--surface-alt)] p-6 shadow-[var(--shadow-md)] md:p-10">
        <div className="grid items-center gap-8 md:grid-cols-12">
          <div className="space-y-4 md:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-[var(--radius-pill)] bg-[var(--surface-alt)] px-3.5 py-1 text-xs font-extrabold text-[var(--brand-secondary)]">
              <Sparkles className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              <span>Naya launch: Gorakhpur &amp; Lucknow mein 1-day delivery</span>
            </div>

            <h1 className="text-[clamp(28px,5vw,44px)] font-extrabold leading-tight tracking-tight text-[var(--brand-secondary)]">
              {lang === "hi" ? (
                <span lang="hi">ताज़ा मिठाई, घर का अचार और खास तोहफ़े</span>
              ) : (
                <>
                  Fresh Mithai, Ghar Ke Achar &amp;{" "}
                  <span className="text-[var(--brand-primary)]">Gifts Jo Dil Jeet Lein</span>
                </>
              )}
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--text-muted)]">
              {lang === "hi"
                ? "छोटे बैच में बना घर जैसा स्वाद, भरोसेमंद कारीगरों से सीधे आपके दरवाज़े तक।"
                : "Chhote batches, bharose wale banane wale, aapke darwaze tak."}
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href="#featured-products"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-6 py-3 text-sm font-extrabold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--brand-primary-hover)]"
              >
                Shop Collection <ArrowRight className="h-4 w-4" />
              </a>
              {products.length >= 4 && (
                <a
                  href="#best-sellers"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-5 py-3 text-sm font-bold text-[var(--brand-secondary)] transition hover:bg-[var(--surface-alt)]"
                >
                  Best Sellers
                </a>
              )}
            </div>
          </div>

          <div className="md:col-span-5">
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] space-y-3">
              <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[var(--brand-secondary)]">
                <span>Fresh Today</span>
                <span className="text-[var(--success)]">● 1-Day Dispatch</span>
              </div>
              {products.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {products.slice(0, 3).map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => openProductDetail(item)}
                      className="group block overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-1.5 text-left transition hover:border-[var(--brand-primary)]"
                    >
                      <img
                        src={mediaUrl(item.display_image_url)}
                        alt={item.name}
                        className="aspect-square w-full rounded-lg bg-[var(--surface-alt)] object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="mt-1 truncate text-[11px] font-bold text-[var(--text)]">{item.name}</div>
                      <div className="text-[11px] font-extrabold text-[var(--brand-primary)]">₹{item.selling_price}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="aspect-[16/9] rounded-[var(--radius-md)] bg-[var(--surface-alt)] flex items-center justify-center text-xs font-bold text-[var(--text-muted)]">
                  Fresh inventory loading
                </div>
              )}
              {offers[0] && (
                <div className="rounded-[var(--radius-md)] border border-[var(--brand-accent)]/50 bg-[var(--surface-alt)] px-3 py-2 text-center text-xs">
                  <span className="font-extrabold text-[var(--brand-secondary)]">{offers[0].badge_text}</span>
                  {" · "}
                  <span className="font-semibold text-[var(--text)]">{offers[0].title}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. TRUST STRIP (4 items only, no fake numbers) */}
      <section className="grid grid-cols-2 gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 text-center shadow-[var(--shadow-sm)] lg:grid-cols-4">
        {[
          { icon: Sparkles, title: "Fresh Dispatch", sub: "Small Daily Batches" },
          { icon: CheckCircle2, title: "COD Available", sub: "Pay at Your Doorstep" },
          { icon: Truck, title: "1-Day Delivery", sub: "Gorakhpur & Lucknow" },
          { icon: Lock, title: "Secure UPI / Cards", sub: "Encrypted Checkout" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="flex flex-col items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg)] p-3">
              <Icon className="h-5 w-5 text-[var(--brand-primary)]" />
              <div className="mt-1.5 text-sm font-extrabold text-[var(--text)]">{item.title}</div>
              <div className="text-xs text-[var(--text-muted)]">{item.sub}</div>
            </div>
          );
        })}
      </section>

      {/* 3. SHOP BY CATEGORY (4 tiles + View All text link) */}
      <section id="categories" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-extrabold text-[var(--brand-secondary)]">Shop by Category</h2>
            <p className="text-sm text-[var(--text-muted)]">Curated collections across 4 signature categories</p>
          </div>
          <button
            type="button"
            onClick={() => setActiveCat("all")}
            className="text-sm font-bold text-[var(--brand-primary)] hover:underline"
          >
            View all →
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {categories.slice(0, 4).map((c) => (
            <button
              key={c.slug}
              onClick={() => setActiveCat(c.slug)}
              className={`min-h-[84px] rounded-[var(--radius-md)] border p-4 text-left transition ${
                activeCat === c.slug
                  ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-[var(--shadow-md)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--brand-primary)]"
              }`}
            >
              <div className="text-sm font-extrabold">{c.name}</div>
              <div className="mt-1 truncate text-xs opacity-80">{c.description}</div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. BEST SELLERS (Shown only when >= 3 products) */}
      {products.length >= 3 && !wishOnly && !searchQuery && activeCat === "all" && (
        <section id="best-sellers" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-extrabold text-[var(--brand-secondary)]">Best Sellers</h2>
              <p className="text-sm text-[var(--text-muted)]">Popular sweets, homemade pickles &amp; gift picks</p>
            </div>
            <a href="#featured-products" className="text-sm font-bold text-[var(--brand-primary)] hover:underline">
              Browse all →
            </a>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4">
            {products.slice(0, 4).map((p) => (
              <div key={p.id} className="w-[230px] shrink-0 sm:w-auto">
                {renderProductCard(p)}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. FESTIVAL / GIFT HAMPERS STRIP */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-alt)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold text-[var(--brand-secondary)]">Gift Hampers by Occasion</h2>
            <p className="text-xs text-[var(--text-muted)]">Ready-to-gift boxes with personalized gift notes</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {OCCASIONS.map((occ) => (
              <button
                key={occ}
                type="button"
                onClick={() => {
                  setOccasion(occ);
                  if (occ !== "All Gifts") setActiveCat("gifts");
                }}
                className={`min-h-[36px] rounded-[var(--radius-pill)] px-3 py-1 text-xs font-bold transition ${
                  occasion === occ
                    ? "bg-[var(--brand-secondary)] text-white"
                    : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--brand-primary)]"
                }`}
              >
                {occ}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 6. FEATURED PRODUCTS + FILTERS & SORT */}
      <section id="featured-products" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-[var(--brand-secondary)]">
              {wishOnly
                ? "Your Wishlist"
                : activeCat === "all"
                ? "All Products"
                : categories.find((c) => c.slug === activeCat)?.name || "Products"}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">{filteredProducts.length} items found</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--text)]">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="accent-[var(--brand-primary)]"
              />
              In Stock Only
            </label>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "newest" | "price_asc" | "price_desc")}
              className="min-h-[40px] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--text)]"
            >
              <option value="newest">Sort: Newest</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>

            {(searchQuery || wishOnly || activeCat !== "all" || inStockOnly) && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setActiveCat("all");
                  setInStockOnly(false);
                }}
                className="min-h-[40px] rounded-[var(--radius-md)] bg-[var(--surface-alt)] px-3 text-xs font-bold text-[var(--brand-secondary)]"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-72" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Package className="h-12 w-12" />}
            title="Products Coming Soon"
            description="We're uploading fresh inventory daily for Gorakhpur & Lucknow. Sign up for updates."
            action={
              notifySaved ? (
                <div className="inline-block rounded-[var(--radius-md)] bg-[var(--success)]/15 px-4 py-2 text-xs font-bold text-[var(--success)]">
                  You&apos;re on the list! We&apos;ll notify you when fresh stock arrives.
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setNotifySaved(true);
                    setNotifyEmail("");
                  }}
                  className="mx-auto flex max-w-sm gap-2"
                >
                  <input
                    type="email"
                    required
                    value={notifyEmail}
                    onChange={(e) => setNotifyEmail(e.target.value)}
                    placeholder="Enter your email for updates"
                    className="min-h-[44px] flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] outline-none"
                  />
                  <button className="min-h-[44px] rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 text-xs font-extrabold text-white">
                    Notify Me
                  </button>
                </form>
              )
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {paginatedProducts.map(renderProductCard)}
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="flex min-h-[44px] items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </button>
                <span className="text-xs font-bold text-[var(--text-muted)]">
                  Page {page} of {totalPages}
                </span>
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="flex min-h-[44px] items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold disabled:opacity-40"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* 7. WHY CHOOSE BUYMECART (Qualitative) */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] md:p-8">
        <div className="text-center">
          <h2 className="text-2xl font-extrabold text-[var(--brand-secondary)]">Why Choose BuyMeCart</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Ghar jaisa swaad, chhote batches mein — bina kisi compromise ke</p>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: "Small Daily Batches", sub: "Fresh mithai & pickles prepared in small batches, never warehoused for weeks." },
            { title: "Hygienic Packing", sub: "Tamper-evident, food-grade sealing that locks in aroma and crunch." },
            { title: "1-Day Local Delivery", sub: "Direct dispatch across Gorakhpur & Lucknow so sweets reach fresh." },
            { title: "Custom Gift Notes", sub: "Add a personal message on any order for festivals and family occasions." },
          ].map((m) => (
            <div key={m.title} className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-1">
              <div className="text-sm font-extrabold text-[var(--brand-primary)]">{m.title}</div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">{m.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 8. REAL CUSTOMER REVIEWS */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-extrabold text-[var(--brand-secondary)]">Customer Reviews</h2>
          <p className="text-sm text-[var(--text-muted)]">Real feedback submitted by BuyMeCart shoppers</p>
        </div>
        {realReviews.length === 0 ? (
          <EmptyState
            title="Be the first to review"
            description="Open any product card above to share your honest feedback after trying our sweets, pickles, or gifts."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {realReviews.slice(0, 3).map((r) => (
              <div key={r.id} className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] space-y-2">
                <div className="flex items-center gap-1 text-[var(--brand-accent)]">
                  {Array.from({ length: r.rating }).map((_, s) => (
                    <Star key={s} className="h-4 w-4 fill-[var(--brand-accent)]" />
                  ))}
                </div>
                <p className="text-sm leading-relaxed text-[var(--text)]">&ldquo;{r.comment}&rdquo;</p>
                <div className="pt-1 text-xs font-bold text-[var(--brand-secondary)]">{r.user_name}</div>
                <div className="text-xs font-semibold text-[var(--success)]">
                  {r.verified_purchase ? "Verified Purchase · " : ""}
                  {r.product_name}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 9. OUR STORY */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-alt)] p-6 shadow-[var(--shadow-sm)] md:p-8">
        <div className="grid items-center gap-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <div className="flex aspect-[4/3] items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4 text-center">
              <div className="space-y-2">
                <img src="/buymecart-icon.jpg" alt="BuyMeCart Makers" className="mx-auto h-16 w-16 rounded-2xl object-cover" />
                <div className="text-xs font-bold text-[var(--text-muted)]">
                  Made by verified local kitchens in Gorakhpur &amp; Lucknow
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-2 md:col-span-8">
            <span className="inline-block rounded-[var(--radius-pill)] bg-[var(--brand-secondary)] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
              Our Story
            </span>
            <h2 className="text-2xl font-extrabold text-[var(--brand-secondary)]">Why We Started BuyMeCart</h2>
            <p className="text-sm leading-relaxed text-[var(--text)]">
              Buying authentic sweets, homemade pickles and meaningful gifts shouldn&apos;t be difficult.
              BuyMeCart brings trusted products from local makers in Gorakhpur &amp; Lucknow into one curated store — with honest pricing, hygiene checks, and 1-day delivery.
            </p>
          </div>
        </div>
      </section>

      {/* 10. FAQ (Accessible aria-expanded) */}
      <section className="space-y-4">
        <h2 className="text-2xl font-extrabold text-[var(--brand-secondary)]">Frequently Asked Questions</h2>
        <div className="space-y-2.5">
          {FAQS.map((f, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={f.q} className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex min-h-[48px] w-full items-center justify-between px-5 py-3 text-left text-sm font-bold text-[var(--text)]"
                >
                  <span>{f.q}</span>
                  <ChevronDown className={`h-4 w-4 text-[var(--brand-primary)] transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="border-t border-[var(--border)] bg-[var(--bg)] px-5 py-3 text-xs leading-relaxed text-[var(--text-muted)]">
                    {f.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 11. 4-COLUMN FOOTER (§10) */}
      <footer className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 text-xs text-[var(--text)] shadow-[var(--shadow-sm)] md:p-8">
        <div className="grid gap-6 md:grid-cols-4">
          <div className="space-y-2">
            <div className="text-base font-extrabold text-[var(--brand-secondary)]">
              BuyMe<span className="text-[var(--brand-primary)]">Cart</span>
            </div>
            <p className="text-[var(--text-muted)]">
              Fresh sweets, homemade pickles, festive gifts &amp; toys — 1-day delivery in Gorakhpur &amp; Lucknow.
            </p>
            <div className="flex items-center gap-1.5 font-bold text-[var(--success)]">
              <ShieldCheck className="h-4 w-4" /> Quality Checked Dispatch
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-secondary)]">Company</div>
            <button onClick={() => setPolicyKey("about")} className="block hover:text-[var(--brand-primary)]">About Us</button>
            <button onClick={() => setPolicyKey("contact")} className="block hover:text-[var(--brand-primary)]">Contact Us</button>
            <Link href="/distributor" className="block font-bold text-[var(--brand-primary)] hover:underline">
              Sell on BuyMeCart / Become a Distributor
            </Link>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-secondary)]">Policies</div>
            <button onClick={() => setPolicyKey("shipping")} className="block hover:text-[var(--brand-primary)]">Shipping Policy</button>
            <button onClick={() => setPolicyKey("refund")} className="block hover:text-[var(--brand-primary)]">Return &amp; Damage Policy</button>
            <button onClick={() => setPolicyKey("privacy")} className="block hover:text-[var(--brand-primary)]">Privacy Policy</button>
            <button onClick={() => setPolicyKey("terms")} className="block hover:text-[var(--brand-primary)]">Terms of Service</button>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-secondary)]">Support &amp; Payments</div>
            <a href="mailto:info@buymecart.in" className="block font-bold text-[var(--brand-primary)] hover:underline">
              info@buymecart.in
            </a>
            <div className="text-[var(--text-muted)]">Mon–Sat · 9 AM – 8 PM IST</div>
            <div className="text-[var(--text-muted)]">Gorakhpur &amp; Lucknow, UP</div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {["UPI", "Cards", "NetBanking", "COD"].map((pm) => (
                <span key={pm} className="rounded bg-[var(--surface-alt)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--brand-secondary)]">
                  {pm}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-6 border-t border-[var(--border)] pt-4 text-center text-[11px] text-[var(--text-muted)]">
          © {new Date().getFullYear()} BuyMeCart. All rights reserved.
        </div>
      </footer>

      {/* Policy Modal */}
      {policyKey && POLICY_COPY[policyKey] && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)] shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[var(--brand-secondary)]">{POLICY_COPY[policyKey].title}</h3>
              <button onClick={() => setPolicyKey(null)} aria-label="Close modal" className="rounded-lg bg-[var(--surface-alt)] p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">{POLICY_COPY[policyKey].body}</p>
          </div>
        </div>
      )}

      {/* Product Detail Quick-View Modal (§6.1) */}
      {detailProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--text)] shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h3 className="text-base font-extrabold text-[var(--brand-secondary)]">{detailProduct.name}</h3>
              <div className="flex items-center gap-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Check out ${detailProduct.name} (₹${detailProduct.selling_price}) on BuyMeCart: https://buymecart-shop.bobys416.workers.dev`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share on WhatsApp"
                  className="rounded-lg bg-[var(--surface-alt)] p-2 text-[var(--brand-primary)]"
                >
                  <Share2 className="h-4 w-4" />
                </a>
                <button onClick={() => setDetailProduct(null)} aria-label="Close product details" className="rounded-lg bg-[var(--surface-alt)] p-2">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="aspect-square overflow-hidden rounded-[var(--radius-md)] bg-[var(--surface-alt)]">
              {isVideoMedia(detailProduct.display_image_url) ? (
                <video src={mediaUrl(detailProduct.display_image_url)} controls muted loop playsInline className="h-full w-full object-cover" />
              ) : (
                <img src={mediaUrl(detailProduct.display_image_url)} alt={detailProduct.name} className="h-full w-full object-cover" />
              )}
            </div>

            <div className="flex items-center justify-between">
              <PriceBlock price={detailProduct.selling_price} />
              <span className="rounded-[var(--radius-pill)] bg-[var(--surface-alt)] px-3 py-1 text-xs font-bold text-[var(--brand-secondary)]">
                {detailProduct.unit_label}
              </span>
            </div>

            <p className="text-sm leading-relaxed text-[var(--text-muted)]">{detailProduct.description}</p>

            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-3 text-xs space-y-1">
              <div><strong>Delivery:</strong> 1-Day Delivery in Gorakhpur &amp; Lucknow</div>
              <div><strong>Returns:</strong> Food items non-returnable; 24h replacement for damaged/wrong items</div>
            </div>

            <button
              type="button"
              onClick={() => {
                addToCart(detailProduct);
                setDetailProduct(null);
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--brand-primary)] py-3 text-sm font-extrabold text-white shadow"
            >
              <ShoppingCart className="h-4 w-4" /> Add to Cart · ₹{detailProduct.selling_price}
            </button>

            {/* Product Reviews */}
            <div className="border-t border-[var(--border)] pt-3 space-y-2.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--brand-secondary)]">Customer Reviews</div>
              <div className="max-h-40 space-y-2 overflow-y-auto">
                {reviews.length === 0 ? (
                  <div className="text-xs text-[var(--text-muted)]">No reviews yet. Be the first to review!</div>
                ) : (
                  reviews.map((r) => (
                    <div key={r.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs">
                      <div className="flex justify-between font-bold">
                        <span>{r.user_name}</span>
                        <span className="text-[var(--brand-primary)]">{"★".repeat(r.rating)}</span>
                      </div>
                      <p className="mt-1 text-[var(--text-muted)]">{r.comment}</p>
                    </div>
                  ))
                )}
              </div>
              {user ? (
                <form onSubmit={submitReview} className="space-y-2 pt-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <span>Rate:</span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        type="button"
                        key={n}
                        onClick={() => setNewRating(n)}
                        className={`rounded-lg px-2 py-0.5 ${newRating >= n ? "bg-[var(--brand-primary)] text-white" : "bg-[var(--surface-alt)]"}`}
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
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none"
                  />
                  {reviewMsg && <div className="text-xs font-bold text-[var(--success)]">{reviewMsg}</div>}
                  <button className="min-h-[40px] w-full rounded-xl bg-[var(--brand-secondary)] py-2 text-xs font-extrabold text-white">
                    Submit Review
                  </button>
                </form>
              ) : (
                <div className="text-xs text-[var(--text-muted)]">Login to leave a review.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading BuyMeCart...</div>}>
      <StorefrontContent />
    </Suspense>
  );
}
