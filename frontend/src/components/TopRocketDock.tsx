"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Heart,
  LogIn,
  LogOut,
  Search,
  ShoppingCart,
  User,
} from "lucide-react";
import { useApp } from "@/context/AppContext";

const CATEGORIES = [
  { href: "/", label: "All" },
  { href: "/?cat=sweets-snacks", label: "Sweets" },
  { href: "/?cat=pickles", label: "Pickles" },
  { href: "/?cat=gifts", label: "Gifts" },
  { href: "/?cat=toys", label: "Toys" },
  { href: "/orders", label: "Orders" },
];

export function TopRocketDock() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, cartCount, setCartOpen, wishlist, searchQuery, setSearchQuery, cartPulse } = useApp();

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pathname !== "/") {
      router.push("/");
    }
  };

  return (
    <header className="relative z-40 mx-auto max-w-[1440px] px-3 pt-3 md:sticky md:top-3 md:z-50 md:px-6 md:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-orange-400/25 bg-[#0a1933]/95 px-3.5 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.38)] backdrop-blur-2xl sm:px-5">
        {/* Logo */}
        <Link href="/" className="order-1 flex items-center gap-2.5 group">
          <img
            src="/buymecart-icon.jpg"
            alt="BuyMeCart"
            className="h-9 w-9 rounded-xl object-cover shadow-md ring-2 ring-orange-400/70 transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10"
          />
          <div className="leading-tight">
            <span className="block text-base font-extrabold tracking-tight text-white">
              BuyMe<span className="text-orange-400">Cart</span>
            </span>
            <span className="block text-[9px] font-semibold uppercase tracking-wider text-blue-200/80">
              Curated Indian Store
            </span>
          </div>
        </Link>

        {/* Prominent Search Bar */}
        <form
          onSubmit={handleSearchSubmit}
          className="order-3 relative w-full md:order-2 md:max-w-sm lg:max-w-md md:flex-1"
        >
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-200/70" />
          <input
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (pathname !== "/") router.push("/");
            }}
            placeholder="Search Kaju Katli, Achar, Gift Hampers..."
            className="w-full rounded-xl border border-white/15 bg-white/10 py-2 pl-10 pr-4 text-xs text-white placeholder-blue-200/60 outline-none transition focus:border-orange-400 focus:bg-white/15"
          />
        </form>

        {/* Categories (Desktop inline, Mobile scrollable strip) */}
        <nav className="order-4 flex w-full items-center gap-1 overflow-x-auto border-t border-white/10 pt-2 md:order-3 md:w-auto md:border-t-0 md:pt-0">
          {CATEGORIES.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href.split("?")[0]) && item.href !== "/";
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-orange-500 text-white shadow"
                    : "text-blue-100 hover:bg-white/10 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Account · Wishlist · Cart */}
        <div className="order-2 flex items-center gap-1.5 sm:gap-2 md:order-4">
          <Link
            href="/?wish=1"
            title="Wishlist"
            className="relative flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-xs font-bold text-white transition hover:bg-white/20"
          >
            <Heart className={`h-4 w-4 ${wishlist.length > 0 ? "fill-orange-400 text-orange-400" : "text-blue-100"}`} />
            <span className="hidden sm:inline">Wishlist</span>
            {wishlist.length > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-extrabold text-white">
                {wishlist.length}
              </span>
            )}
          </Link>

          {user ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5">
              <User className="h-3.5 w-3.5 text-orange-300" />
              <span className="hidden text-xs font-bold text-white sm:inline">{user.name.split(" ")[0]}</span>
              <button
                onClick={logout}
                title="Logout"
                className="rounded-lg p-1 text-blue-200 transition hover:bg-rose-500/30 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20"
            >
              <LogIn className="h-3.5 w-3.5 text-orange-300" />
              <span>Account</span>
            </Link>
          )}

          <button
            onClick={() => setCartOpen(true)}
            className={`relative flex items-center gap-1.5 rounded-xl bg-orange-500 px-3 py-2 text-xs font-extrabold text-white shadow-md transition hover:bg-orange-600 hover:shadow-[0_0_20px_rgba(249,115,22,0.5)] ${
              cartPulse ? "scale-110 ring-2 ring-white" : "scale-100"
            }`}
          >
            <ShoppingCart className="h-4 w-4" />
            <span>Cart</span>
            {cartCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0a1933] px-1 text-[10px] font-extrabold text-white">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
