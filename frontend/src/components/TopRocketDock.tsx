"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Candy,
  Gift,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  PackagePlus,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  ToyBrick,
} from "lucide-react";
import { useApp } from "@/context/AppContext";

const DOCK_ITEMS = [
  { href: "/", label: "Store", icon: ShoppingBag, color: "from-blue-600 to-blue-700" },
  { href: "/?cat=sweets-snacks", label: "Sweets", icon: Candy, color: "from-orange-500 to-amber-500" },
  { href: "/?cat=pickles", label: "Pickles", icon: Sparkles, color: "from-emerald-500 to-teal-600" },
  { href: "/?cat=gifts", label: "Gifts", icon: Gift, color: "from-pink-500 to-rose-600" },
  { href: "/?cat=toys", label: "Toys", icon: ToyBrick, color: "from-indigo-500 to-blue-600" },
  { href: "/orders", label: "Orders", icon: History, color: "from-sky-500 to-blue-600" },
];

export function TopRocketDock() {
  const pathname = usePathname();
  const { user, logout, cartCount, setCartOpen } = useApp();

  return (
    <header className="relative z-40 mx-auto max-w-[1440px] px-3 pt-3 md:sticky md:top-3 md:z-50 md:px-6 md:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-orange-400/30 bg-[#0e2144]/95 px-3 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.35)] backdrop-blur-2xl sm:px-4 md:gap-3">
        {/* Brand Logo */}
        <Link href="/" className="order-1 flex items-center gap-2 group sm:gap-2.5">
          <img
            src="/buymecart-icon.jpg"
            alt="BuyMeCart"
            className="h-9 w-9 rounded-xl object-cover shadow-md ring-2 ring-orange-400/70 transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10"
          />
          <div className="leading-tight">
            <span className="block text-sm font-extrabold tracking-tight text-white sm:text-base">
              BuyMe<span className="text-orange-400">Cart</span>
            </span>
            <span className="block text-[9px] font-semibold uppercase tracking-wider text-blue-200 sm:text-[10px]">
              Unified Store
            </span>
          </div>
        </Link>

        {/* Apple RocketDock-style Floating Top Menu */}
        <nav className="order-3 flex w-full items-center justify-between gap-1 overflow-x-auto rounded-2xl border border-white/15 bg-white/10 px-2 py-1.5 backdrop-blur-xl md:order-2 md:w-auto md:max-w-full md:justify-start md:gap-1.5 md:px-2.5">
          {DOCK_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href.split("?")[0]);
            return (
              <Link
                key={item.label}
                href={item.href}
                title={item.label}
                className={`group relative flex shrink-0 flex-col items-center rounded-xl px-2 py-1 transition-all duration-200 md:px-2.5 md:py-1.5 md:hover:-translate-y-1 md:hover:scale-110 ${
                  active
                    ? "bg-white/20 shadow-md ring-1 ring-orange-400/60"
                    : "hover:bg-white/10"
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br ${item.color} text-white shadow-sm`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-blue-100">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Cart & Auth Actions */}
        <div className="order-2 flex items-center gap-1.5 sm:gap-2 md:order-3">
          <button
            onClick={() => setCartOpen(true)}
            className="relative flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-md transition hover:brightness-110"
          >
            <ShoppingCart className="h-4 w-4" />
            <span>Cart</span>
            {cartCount > 0 && (
              <span className="ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-950 px-1 text-[11px] font-extrabold text-white">
                {cartCount}
              </span>
            )}
          </button>

          {user ? (
            <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 shadow-sm">
              <div className="text-right leading-tight">
                <div className="text-xs font-bold text-white">{user.name.split(" ")[0]}</div>
                <div className="text-[10px] font-semibold uppercase text-orange-300">{user.role}</div>
              </div>
              <button
                onClick={logout}
                title="Logout"
                className="rounded-lg p-1.5 text-blue-200 transition hover:bg-rose-500/30 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="flex items-center gap-1.5 rounded-xl border border-white/25 bg-blue-700/80 px-3.5 py-2 text-xs font-bold text-white shadow-md transition hover:bg-blue-600"
            >
              <LogIn className="h-4 w-4" />
              <span>Login</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
