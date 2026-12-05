"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Heart, LogIn, LogOut, Moon, Search, ShoppingCart, Sun, User } from "lucide-react";
import { useApp, StorefrontProduct } from "@/context/AppContext";
import { apiFetch } from "@/lib/api";

const CATEGORIES = [
  { href: "/?cat=sweets-snacks", label: "Sweets & Snacks" },
  { href: "/?cat=pickles", label: "Homemade Pickles" },
  { href: "/?cat=gifts", label: "Gifts" },
  { href: "/?cat=toys", label: "Toys" },
];

export function TopRocketDock() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    logout,
    cartCount,
    setCartOpen,
    wishlist,
    searchQuery,
    setSearchQuery,
    cartPulse,
    theme,
    toggleTheme,
  } = useApp();

  const [suggestions, setSuggestions] = useState<StorefrontProduct[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      apiFetch<StorefrontProduct[]>(`/api/storefront/products?q=${encodeURIComponent(q)}`)
        .then((res) => setSuggestions(res.slice(0, 5)))
        .catch(() => setSuggestions([]));
    }, 200);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggest(false);
    if (pathname !== "/") router.push("/");
  };

  return (
    <header className="relative z-40 border-b border-[var(--border)] bg-[var(--surface)]/95 shadow-[var(--shadow-sm)] backdrop-blur-xl md:sticky md:top-0 md:z-50">
      <div className="mx-auto w-full max-w-[1440px] px-3 py-2.5 sm:px-4 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Logo (Transparent / Clean Fit) */}
          <Link href="/" className="order-1 flex items-center gap-2 group" aria-label="BuyMeCart Home">
            <img
              src="/buymecart-logo.jpg"
              alt="BuyMeCart"
              className="h-11 w-auto rounded-[var(--radius-md)] object-contain transition-transform duration-200 group-hover:scale-105 sm:h-12"
            />
          </Link>

          {/* Search with Autosuggest */}
          <form
            id="header-search"
            onSubmit={handleSearchSubmit}
            className="order-3 relative w-full md:order-2 md:max-w-md md:flex-1"
          >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              value={searchQuery}
              onFocus={() => setShowSuggest(true)}
              onBlur={() => setTimeout(() => setShowSuggest(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSuggest(true);
                if (pathname !== "/") router.push("/");
              }}
              aria-label="Search products"
              placeholder="Search Kaju Katli, Achar, Gift Hampers…"
              className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] py-2 pl-10 pr-4 text-sm text-[var(--text)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--brand-primary)]"
            />
            {showSuggest && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-md)]">
                {suggestions.map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    onMouseDown={() => {
                      setSearchQuery(s.name);
                      setShowSuggest(false);
                      if (pathname !== "/") router.push("/");
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-alt)]"
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="font-bold text-[var(--brand-primary)]">₹{s.selling_price}</span>
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Actions: Theme · Wishlist · Account · Cart */}
          <div className="order-2 flex items-center gap-2 md:order-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] transition hover:bg-[var(--surface-alt)]"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-[var(--brand-accent)]" />}
            </button>

            <Link
              href="/?wish=1"
              aria-label="Wishlist"
              className="relative flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-bold text-[var(--text)] transition hover:bg-[var(--surface-alt)]"
            >
              <Heart className={`h-4 w-4 ${wishlist.length > 0 ? "fill-[var(--brand-primary)] text-[var(--brand-primary)]" : ""}`} />
              <span className="hidden sm:inline">Wishlist</span>
              {wishlist.length > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand-primary)] px-1 text-[10px] font-extrabold text-white">
                  {wishlist.length}
                </span>
              )}
            </Link>

            {user ? (
              <div className="flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-2.5">
                <Link href="/orders" className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
                  <User className="h-4 w-4 text-[var(--brand-primary)]" />
                  <span className="hidden sm:inline">{user.name.split(" ")[0]}</span>
                </Link>
                <button
                  onClick={logout}
                  aria-label="Logout"
                  title="Logout"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--danger)]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link
                href="/auth"
                className="flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-bold text-[var(--text)] transition hover:bg-[var(--surface-alt)]"
              >
                <LogIn className="h-4 w-4 text-[var(--brand-primary)]" />
                <span>Account</span>
              </Link>
            )}

            <button
              onClick={() => setCartOpen(true)}
              aria-label="Open Cart"
              className={`relative flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3.5 text-xs font-extrabold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--brand-primary-hover)] ${
                cartPulse ? "scale-105 ring-2 ring-[var(--brand-accent)]" : ""
              }`}
            >
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand-secondary)] px-1 text-[10px] font-extrabold text-white">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Category Strip */}
        <nav aria-label="Categories" className="mt-2.5 flex items-center gap-2 overflow-x-auto border-t border-[var(--border)] pt-2">
          <Link
            href="/"
            className="shrink-0 rounded-[var(--radius-pill)] bg-[var(--surface-alt)] px-3 py-1.5 text-xs font-bold text-[var(--brand-secondary)] hover:brightness-95"
          >
            All Store
          </Link>
          {CATEGORIES.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="shrink-0 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/orders"
            className="ml-auto hidden shrink-0 text-xs font-bold text-[var(--brand-secondary)] hover:underline md:inline-block"
          >
            My Orders →
          </Link>
        </nav>
      </div>
    </header>
  );
}
