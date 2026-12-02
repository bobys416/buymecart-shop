"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Sparkles, X } from "lucide-react";

export function WelcomeModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const seen = sessionStorage.getItem("bmc_welcomed");
    if (!seen) {
      setOpen(true);
      sessionStorage.setItem("bmc_welcomed", "1");
    }
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/80 bg-white/85 p-6 shadow-2xl backdrop-blur-2xl">
        <button
          onClick={() => setOpen(false)}
          aria-label="Close welcome message"
          className="absolute right-4 top-4 rounded-full bg-slate-100 p-1.5 text-slate-600 transition hover:bg-slate-200"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <img
            src="/buymecart-logo.jpg"
            alt="BuyMeCart"
            className="mb-4 h-24 w-auto rounded-2xl object-contain shadow-sm"
          />
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Welcome to BuyMeCart</span>
          </div>
          <h2 className="mt-3 text-2xl font-extrabold text-slate-900">
            Swagat hai aapka! One Brand, Every Celebration.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Fresh Sweets &amp; Snacks, Homemade Pickles, Curated Gifts, aur Kids Toys—sab kuch ek hi
            trusted <strong className="text-blue-900">BuyMeCart</strong> experience mein, secure
            Online &amp; COD checkout ke saath.
          </p>

          <div className="mt-4 flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/80 px-3 py-2 text-xs font-semibold text-blue-900">
            <ShieldCheck className="h-4 w-4 text-blue-700" />
            <span>Verified Accounts · Instant Order History · 100% Quality Checked</span>
          </div>

          <div className="mt-6 flex w-full gap-3">
            <button
              onClick={() => setOpen(false)}
              className="flex-1 rounded-xl bg-gradient-to-r from-blue-800 to-blue-900 px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:brightness-110"
            >
              Start Shopping
            </button>
            <Link
              href="/auth"
              onClick={() => setOpen(false)}
              className="flex-1 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2.5 text-sm font-bold text-orange-700 transition hover:bg-orange-100"
            >
              Login / Register
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
