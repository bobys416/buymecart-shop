"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Headphones,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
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

interface ReviewItem {
  id: number;
  user_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

interface OfferBanner {
  id: number;
  title: string;
  subtitle: string;
  badge_text: string;
  discount_percent: number;
  category_slug: string;
}

const ITEMS_PER_PAGE = 30;

const COLLECTION_CARDS = [
  {
    slug: "sweets-snacks",
    title: "Sweets & Snacks",
    sub: "Mithai, Namkeen & Hot Bites",
    bg: "from-amber-100/90 to-orange-100/90",
    accent: "text-orange-700",
  },
  {
    slug: "pickles",
    title: "Pickles & Condiments",
    sub: "Traditional Homemade Achar",
    bg: "from-emerald-100/90 to-teal-100/90",
    accent: "text-emerald-700",
  },
  {
    slug: "gifts",
    title: "Curated Gifts",
    sub: "Festive Boxes & Hampers",
    bg: "from-rose-100/90 to-pink-100/90",
    accent: "text-rose-700",
  },
  {
    slug: "toys",
    title: "Kids & Toys",
    sub: "STEM Kits & Playtime",
    bg: "from-blue-100/90 to-indigo-100/90",
    accent: "text-blue-700",
  },
];

const TESTIMONIALS = [
  {
    name: "Ayesha K.",
    quote: "The sweets and festive gift boxes arrived super fresh! Packaging looks premium and delivery was fast.",
  },
  {
    name: "Rohan M.",
    quote: "Ordered homemade mango pickle and Kaju Katli together in one cart—seamless Online & COD experience!",
  },
  {
    name: "Sara V.",
    quote: "Loved the STEM toy kit and personalized gift hamper. Truly a one-stop BuyMeCart storefront.",
  },
];

function StorefrontContent() {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("cat") || "all";

  const [categories, setCategories] = useState<Category[]>([]);
  const [offers, setOffers] = useState<OfferBanner[]>([]);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [activeCat, setActiveCat] = useState(initialCat);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const { addToCart, setCartOpen, user, token } = useApp();

  // Review Modal state
  const [reviewProduct, setReviewProduct] = useState<StorefrontProduct | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState("");
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveCat(searchParams.get("cat") || "all");
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    apiFetch<Category[]>("/api/storefront/categories")
      .then(setCategories)
      .catch(() => {});
    apiFetch<OfferBanner[]>("/api/storefront/offers")
      .then(setOffers)
      .catch(() => {});
  }, []);

  const loadProducts = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (activeCat !== "all") params.set("category", activeCat);
    if (search.trim()) params.set("q", search.trim());
    apiFetch<StorefrontProduct[]>(`/api/storefront/products?${params.toString()}`)
      .then((data) => {
        setProducts(data);
        setPage(1);
      })
      .catch(() => setProducts([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProducts();
  }, [activeCat, search]);

  const openReviews = async (p: StorefrontProduct) => {
    setReviewProduct(p);
    setReviewMsg(null);
    try {
      const list = await apiFetch<ReviewItem[]>(`/api/storefront/products/${p.id}/reviews`);
      setReviews(list);
    } catch {
      setReviews([]);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewProduct || !token) return;
    setReviewMsg(null);
    try {
      await apiFetch(
        `/api/storefront/products/${reviewProduct.id}/reviews`,
        {
          method: "POST",
          body: JSON.stringify({ rating: newRating, comment: newComment }),
        },
        token
      );
      setNewComment("");
      setReviewMsg("Thanks! Your review is live.");
      const list = await apiFetch<ReviewItem[]>(`/api/storefront/products/${reviewProduct.id}/reviews`);
      setReviews(list);
      loadProducts();
    } catch (err) {
      setReviewMsg(err instanceof Error ? err.message : "Could not post review");
    }
  };

  const totalPages = Math.max(1, Math.ceil(products.length / ITEMS_PER_PAGE));
  const paginatedProducts = products.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  return (
    <div className="space-y-10">
      {/* Editorial Split Hero Banner (Rich Navy + Orange-Bronze Glass) */}
      <section className="relative overflow-hidden rounded-[2rem] border border-orange-400/30 bg-gradient-to-br from-[#0f254a]/90 via-[#18315f]/85 to-[#4a2210]/85 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.35)] backdrop-blur-2xl md:p-10">
        <div className="grid items-center gap-8 md:grid-cols-12">
          <div className="md:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-400/40 bg-orange-500/20 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-orange-200 shadow-sm">
              <ShieldCheck className="h-3.5 w-3.5 text-orange-400" />
              <span>100% BuyMeCart Curated Store</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white md:text-5xl md:leading-[1.1]">
              Crafted Treats &amp;{" "}
              <span className="bg-gradient-to-r from-orange-400 to-amber-300 bg-clip-text text-transparent">
                Thoughtful Gifts
              </span>
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-blue-100">
              Fresh Sweets &amp; Snacks, Homemade Pickles, Festive Gift Boxes, aur Kids Toys—sab kuch
              ek hi trusted <strong className="text-orange-300">BuyMeCart</strong> brand ke saath.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-orange-500 to-amber-600 px-6 py-3 text-xs font-extrabold text-white shadow-lg transition hover:brightness-110"
              >
                Shop the Collection <ArrowRight className="h-4 w-4" />
              </a>
              <div className="relative flex-1 min-w-[210px] max-w-xs">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search sweets, pickles, gifts..."
                  className="w-full rounded-full border border-white/30 bg-white/95 py-2.5 pl-10 pr-4 text-xs text-slate-900 shadow-sm outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <div className="flex -space-x-2">
                {["A", "R", "S"].map((ch, idx) => (
                  <span
                    key={idx}
                    className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#0f254a] bg-gradient-to-br from-blue-500 to-orange-500 text-[10px] font-bold text-white"
                  >
                    {ch}
                  </span>
                ))}
              </div>
              <div className="text-xs font-semibold text-blue-100">
                <strong className="text-white">10,000+ Happy Families</strong> across India
              </div>
            </div>
          </div>

          <div className="md:col-span-5 flex justify-center">
            <div className="relative rounded-3xl border border-orange-300/30 bg-white/95 p-4 shadow-2xl">
              <img
                src="/buymecart-logo.jpg"
                alt="BuyMeCart"
                className="max-h-56 w-auto rounded-2xl object-contain"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Live Offers Banner Strip (Published by Admin / Partners) */}
      {offers.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {offers.map((of) => (
            <button
              key={of.id}
              onClick={() => {
                setActiveCat(of.category_slug || "all");
                document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="flex items-center justify-between rounded-2xl border border-orange-300/60 bg-gradient-to-r from-orange-600/90 to-amber-800/90 p-4 text-left text-white shadow-lg backdrop-blur-xl transition hover:-translate-y-0.5"
            >
              <div>
                <span className="inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                  {of.badge_text} · {of.discount_percent}% OFF
                </span>
                <div className="mt-1 text-sm font-extrabold">{of.title}</div>
                {of.subtitle && <div className="text-[11px] text-orange-100">{of.subtitle}</div>}
              </div>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          ))}
        </section>
      )}

      {/* Featured Collections (4 Category Cards) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-extrabold text-white">Featured Collections</h2>
            <p className="text-xs text-blue-200">Handpicked BuyMeCart categories for every occasion</p>
          </div>
          <button
            onClick={() => setActiveCat("all")}
            className="inline-flex items-center gap-1 text-xs font-bold text-orange-300 hover:underline"
          >
            View All Collections <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COLLECTION_CARDS.map((col) => (
            <button
              key={col.slug}
              onClick={() => {
                setActiveCat(col.slug);
                document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
              }}
              className={`group flex items-center justify-between rounded-3xl border border-white/90 bg-gradient-to-br ${col.bg} p-5 text-left shadow-md backdrop-blur-xl transition-all hover:-translate-y-1 hover:shadow-xl`}
            >
              <div>
                <div className={`text-base font-extrabold ${col.accent}`}>{col.title}</div>
                <div className="mt-0.5 text-xs text-slate-600">{col.sub}</div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-slate-800 shadow transition-transform group-hover:translate-x-1">
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Best Sellers / Product Catalog */}
      <section id="catalog" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-white">Best Sellers</h2>
            <p className="text-xs text-blue-200">
              Showing {paginatedProducts.length} of {products.length} items (max 30 per page)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setActiveCat("all")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                activeCat === "all"
                  ? "bg-blue-900 text-white shadow"
                  : "border border-white bg-white/80 text-slate-700 hover:bg-white"
              }`}
            >
              All
            </button>
            {categories.map((c) => (
              <button
                key={c.slug}
                onClick={() => setActiveCat(c.slug)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  activeCat === c.slug
                    ? "bg-orange-500 text-white shadow"
                    : "border border-white bg-white/80 text-slate-700 hover:bg-white"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-80 animate-pulse rounded-3xl bg-white/60 border border-white" />
            ))}
          </div>
        ) : paginatedProducts.length === 0 ? (
          <div className="rounded-3xl border border-white/80 bg-white/75 p-12 text-center text-sm text-slate-600 backdrop-blur-xl">
            Is category mein abhi koi item nahi mila.
          </div>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {paginatedProducts.map((p) => {
                const mediaSrc = p.display_image_url;
                const isVideo = isVideoMedia(mediaSrc);
                return (
                  <Tilt3DCard
                    key={p.id}
                    className="group flex flex-col overflow-hidden rounded-3xl border border-orange-300/25 bg-gradient-to-b from-[#122952]/90 to-[#2b170e]/90 p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.3)] backdrop-blur-xl"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-2xl bg-slate-900/50">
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
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      )}
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-blue-950/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-300 ring-1 ring-orange-400/40 backdrop-blur">
                        {p.brand}
                      </span>
                      {isVideo && (
                        <span className="absolute bottom-2.5 right-2.5 rounded-full bg-orange-500/95 px-2.5 py-0.5 text-[10px] font-bold text-white shadow">
                          VIDEO
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex flex-1 flex-col justify-between space-y-2">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-extrabold text-white leading-snug">{p.name}</h3>
                          <span className="shrink-0 rounded-lg bg-orange-500/25 px-2 py-0.5 text-[11px] font-bold text-orange-300 ring-1 ring-orange-400/30">
                            {p.unit_label}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-blue-100/80">{p.description}</p>

                        <button
                          onClick={() => openReviews(p)}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-amber-300 hover:bg-white/20"
                        >
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          <span>{p.avg_rating ?? 4.7}</span>
                          <span className="text-blue-200">({p.review_count ?? 0})</span>
                          <MessageSquare className="h-3 w-3 ml-0.5 text-orange-300" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-white/15">
                        <div>
                          <div className="text-lg font-extrabold text-white">₹{p.selling_price}</div>
                          <div className={`text-[10px] font-semibold ${p.stock_qty > 0 ? "text-emerald-300" : "text-rose-300"}`}>
                            {p.stock_qty > 0 ? `In Stock (${p.stock_qty})` : "Out of Stock"}
                          </div>
                        </div>
                        <button
                          disabled={p.stock_qty <= 0}
                          onClick={() => {
                            addToCart(p);
                            setCartOpen(true);
                          }}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-amber-600 text-white shadow-md transition hover:scale-105 disabled:opacity-40 disabled:cursor-not-allowed"
                          title={p.stock_qty > 0 ? "Add to Cart" : "Out of Stock"}
                        >
                          <ShoppingBag className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </Tilt3DCard>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="flex items-center gap-1 rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs font-bold text-slate-700 shadow-sm disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                  <button
                    key={num}
                    onClick={() => setPage(num)}
                    className={`h-8 w-8 rounded-xl text-xs font-extrabold transition ${
                      page === num ? "bg-blue-900 text-white shadow" : "border border-white/80 bg-white/80 text-slate-700"
                    }`}
                  >
                    {num}
                  </button>
                ))}
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="flex items-center gap-1 rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs font-bold text-slate-700 shadow-sm disabled:opacity-40"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* What Our Customers Say */}
      <section className="space-y-4">
        <h2 className="text-center text-2xl font-extrabold text-white">What Our Customers Say</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {TESTIMONIALS.map((t, i) => (
            <div key={i} className="rounded-3xl border border-orange-300/25 bg-[#10254b]/80 p-5 shadow-md backdrop-blur-xl space-y-2">
              <div className="flex gap-0.5 text-amber-400">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star key={s} className="h-3.5 w-3.5 fill-amber-400" />
                ))}
              </div>
              <p className="text-xs leading-relaxed text-blue-100">&ldquo;{t.quote}&rdquo;</p>
              <div className="text-xs font-extrabold text-white">
                {t.name} <span className="font-semibold text-emerald-300">· Verified Buyer</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4-Column Trust Strip */}
      <section className="grid gap-4 rounded-3xl border border-orange-300/25 bg-[#10254b]/80 p-5 shadow-sm backdrop-blur-xl sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-3">
          <Truck className="h-7 w-7 text-orange-400" />
          <div>
            <div className="text-xs font-extrabold text-white">Fast &amp; Reliable Delivery</div>
            <div className="text-[11px] text-blue-200">Fresh dispatch across India</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-7 w-7 text-orange-400" />
          <div>
            <div className="text-xs font-extrabold text-white">Secure Payments</div>
            <div className="text-[11px] text-blue-200">Online &amp; Cash on Delivery</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <RotateCcw className="h-7 w-7 text-emerald-400" />
          <div>
            <div className="text-xs font-extrabold text-white">Quality Assured</div>
            <div className="text-[11px] text-blue-200">100% BuyMeCart verified</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Headphones className="h-7 w-7 text-amber-300" />
          <div>
            <div className="text-xs font-extrabold text-white">Friendly Support</div>
            <a href="mailto:info@buymecart.in" className="text-[11px] text-orange-300 hover:underline">
              info@buymecart.in
            </a>
          </div>
        </div>
      </section>

      {/* Branded BuyMeCart Footer */}
      <footer className="rounded-3xl bg-gradient-to-r from-blue-950 to-slate-900 p-7 text-white shadow-xl">
        <div className="grid gap-6 md:grid-cols-4">
          <div className="space-y-2">
            <div className="text-lg font-extrabold">
              BuyMe<span className="text-orange-400">Cart</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Your single trusted destination for authentic sweets, homemade pickles, curated gifts, and kids toys.
            </p>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="font-bold text-orange-400 uppercase">Shop</div>
            <div><Link href="/?cat=sweets-snacks" className="text-slate-300 hover:text-white">Sweets &amp; Snacks</Link></div>
            <div><Link href="/?cat=pickles" className="text-slate-300 hover:text-white">Pickles &amp; Condiments</Link></div>
            <div><Link href="/?cat=gifts" className="text-slate-300 hover:text-white">Curated Gifts</Link></div>
            <div><Link href="/?cat=toys" className="text-slate-300 hover:text-white">Kids &amp; Toys</Link></div>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="font-bold text-orange-400 uppercase">Account &amp; Help</div>
            <div><Link href="/auth" className="text-slate-300 hover:text-white">Customer Login</Link></div>
            <div><Link href="/orders" className="text-slate-300 hover:text-white">Order History</Link></div>
            <div>
              <a href="mailto:info@buymecart.in" className="text-orange-300 hover:underline">
                Support: info@buymecart.in
              </a>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            <div className="font-bold text-orange-400 uppercase">Stay Updated</div>
            <p className="text-slate-300">Festive combos aur naye offers ki updates ke liye.</p>
            <div className="text-[11px] text-slate-400">© 2026 BuyMeCart. All rights reserved.</div>
          </div>
        </div>
      </footer>

      {/* Ratings & Reviews Modal */}
      {reviewProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-3xl border border-white/80 bg-white/95 p-5 shadow-2xl backdrop-blur-2xl space-y-4">
            <button
              onClick={() => setReviewProduct(null)}
              className="absolute right-4 top-4 rounded-full bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
            <div>
              <div className="text-xs font-bold uppercase text-orange-600">BuyMeCart Ratings &amp; Reviews</div>
              <h3 className="text-lg font-extrabold text-slate-900">{reviewProduct.name}</h3>
            </div>

            <div className="max-h-48 space-y-2 overflow-y-auto">
              {reviews.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                  No reviews yet. Be the first to rate this item!
                </div>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="rounded-2xl border border-slate-100 bg-white p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{r.user_name}</span>
                      <span className="flex items-center gap-0.5 font-bold text-amber-600">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {r.rating}/5
                      </span>
                    </div>
                    <p className="text-slate-600">{r.comment}</p>
                  </div>
                ))
              )}
            </div>

            {user ? (
              <form onSubmit={submitReview} className="border-t border-slate-200 pt-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Your Rating:</span>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button type="button" key={star} onClick={() => setNewRating(star)} className="p-0.5">
                      <Star className={`h-5 w-5 ${star <= newRating ? "fill-amber-400 text-amber-500" : "text-slate-300"}`} />
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  rows={2}
                  placeholder="Write your review..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
                />
                {reviewMsg && <div className="text-xs font-bold text-emerald-700">{reviewMsg}</div>}
                <button className="w-full rounded-xl bg-blue-900 py-2.5 text-xs font-bold text-white shadow">
                  Submit Review
                </button>
              </form>
            ) : (
              <div className="rounded-xl bg-blue-50 p-3 text-center text-xs font-semibold text-blue-900">
                Review likhne ke liye pehle Login karein.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-500">Loading BuyMeCart...</div>}>
      <StorefrontContent />
    </Suspense>
  );
}
