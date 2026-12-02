import type { Metadata } from "next";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { StorefrontShell } from "@/components/StorefrontShell";
import { RainThunderEffect } from "@/components/RainThunderEffect";

export const metadata: Metadata = {
  title: "BuyMeCart — Sweets, Pickles, Gifts & Toys",
  description: "Single-brand unified e-commerce platform for Sweets & Snacks, Homemade Pickles, Gifts, and Toys.",
  icons: {
    icon: "/buymecart-icon.jpg",
    apple: "/buymecart-icon.jpg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className="relative min-h-screen overflow-x-clip bg-gradient-to-br from-[#0b1b36] via-[#162a4f] to-[#3b1a0c] font-sans text-slate-900 antialiased">
        <RainThunderEffect />
        {/* 4D Ambient Dynamic Depth Orbs (Navy + Orange -> Warm Bronze) */}
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="absolute -left-24 -top-24 h-96 w-96 animate-pulse rounded-full bg-blue-600/25 blur-3xl" />
          <div className="absolute -right-24 top-1/3 h-96 w-96 animate-pulse rounded-full bg-orange-600/25 blur-3xl" />
        </div>
        <AppProvider>
          <StorefrontShell>{children}</StorefrontShell>
        </AppProvider>
      </body>
    </html>
  );
}
