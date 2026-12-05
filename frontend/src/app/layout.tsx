import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { StorefrontShell } from "@/components/StorefrontShell";
import { RainThunderEffect } from "@/components/RainThunderEffect";

const headingFont = Poppins({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "800"],
  display: "swap",
  variable: "--font-heading",
});

const bodyFont = Inter({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "BuyMeCart — Fresh Sweets, Homemade Pickles & Curated Gifts",
  description:
    "Fresh mithai, homemade pickles and festive gifts with 1-day delivery in Gorakhpur & Lucknow. COD available.",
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
    <html lang="en" className={`${headingFont.variable} ${bodyFont.variable} scroll-smooth`}>
      <body className="relative min-h-screen overflow-x-clip bg-[var(--bg)] text-[var(--text)] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-[var(--brand-primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white"
        >
          Skip to content
        </a>
        <RainThunderEffect />
        <AppProvider>
          <StorefrontShell>{children}</StorefrontShell>
        </AppProvider>
      </body>
    </html>
  );
}
