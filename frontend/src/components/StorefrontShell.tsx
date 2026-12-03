"use client";

import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { TopRocketDock } from "@/components/TopRocketDock";
import { WelcomeModal } from "@/components/WelcomeModal";
import { CartDrawer } from "@/components/CartDrawer";

export function StorefrontShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPortal = pathname.startsWith("/admin") || pathname.startsWith("/distributor");

  if (isPortal) {
    return <div className="min-h-screen">{children}</div>;
  }

  return (
    <>
      <WelcomeModal />
      <TopRocketDock />
      <CartDrawer />
      <main className="mx-auto max-w-[1440px] px-3 py-5 md:px-6">{children}</main>

      {/* Floating WhatsApp Support CTA */}
      <a
        href="https://wa.me/918953241907?text=Hi%20BuyMeCart%20Support%2C%20I%20need%20help%20with%20an%20order."
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
        className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-3 text-xs font-extrabold text-white shadow-[0_10px_30px_rgba(5,150,105,0.45)] transition hover:scale-105 hover:bg-emerald-500"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="hidden sm:inline">WhatsApp Support</span>
      </a>
    </>
  );
}
