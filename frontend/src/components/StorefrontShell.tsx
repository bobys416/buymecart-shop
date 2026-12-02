"use client";

import { usePathname } from "next/navigation";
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
    </>
  );
}
