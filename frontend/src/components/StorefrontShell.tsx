"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, Search, ShoppingCart, User } from "lucide-react";
import { TopRocketDock } from "@/components/TopRocketDock";
import { WelcomeModal } from "@/components/WelcomeModal";
import { CartDrawer } from "@/components/CartDrawer";
import { useApp } from "@/context/AppContext";

export function StorefrontShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { toastMsg, cartCount, setCartOpen } = useApp();
  const isPortal = pathname.startsWith("/admin") || pathname.startsWith("/distributor");

  if (isPortal) {
    return <div className="min-h-screen">{children}</div>;
  }

  return (
    <>
      <WelcomeModal />
      <TopRocketDock />
      <CartDrawer />
      <main id="main-content" className="mx-auto w-full max-w-[1440px] px-3 py-5 pb-24 sm:px-4 lg:px-6 md:pb-10">
        {children}
      </main>

      {/* Add-to-Cart Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-[65] flex -translate-x-1/2 items-center gap-3 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--brand-secondary)] px-4 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-md)] md:bottom-6"
        >
          <span>{toastMsg}</span>
          <button
            onClick={() => setCartOpen(true)}
            className="rounded-full bg-[var(--brand-accent)] px-2.5 py-1 text-[11px] font-extrabold text-[#2B1B12]"
          >
            View Cart
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-[var(--border)] bg-[var(--surface)]/95 px-2 py-1.5 backdrop-blur-xl md:hidden"
      >
        <Link href="/" className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center text-[11px] font-bold text-[var(--text)]">
          <Home className="h-5 w-5 text-[var(--brand-primary)]" />
          <span>Home</span>
        </Link>
        <Link href="/#categories" className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center text-[11px] font-bold text-[var(--text)]">
          <LayoutGrid className="h-5 w-5 text-[var(--brand-secondary)]" />
          <span>Categories</span>
        </Link>
        <Link href="/#header-search" className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center text-[11px] font-bold text-[var(--text)]">
          <Search className="h-5 w-5 text-[var(--text-muted)]" />
          <span>Search</span>
        </Link>
        <button
          onClick={() => setCartOpen(true)}
          className="relative flex min-h-[44px] min-w-[44px] flex-col items-center justify-center text-[11px] font-bold text-[var(--text)]"
        >
          <ShoppingCart className="h-5 w-5 text-[var(--brand-primary)]" />
          <span>Cart</span>
          {cartCount > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand-primary)] px-1 text-[10px] font-extrabold text-white">
              {cartCount}
            </span>
          )}
        </button>
        <Link href="/orders" className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center text-[11px] font-bold text-[var(--text)]">
          <User className="h-5 w-5 text-[var(--brand-secondary)]" />
          <span>Account</span>
        </Link>
      </nav>
    </>
  );
}
