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
      <body className="relative min-h-screen overflow-x-clip bg-gradient-to-br from-[#071329] via-[#0b1b36] to-[#11274f] font-sans text-white antialiased">
        <RainThunderEffect />
        <AppProvider>
          <StorefrontShell>{children}</StorefrontShell>
        </AppProvider>
      </body>
    </html>
  );
}
