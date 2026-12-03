"use client";

import { useEffect, useState } from "react";
import { Gift, MessageCircle, X } from "lucide-react";

export function WelcomeModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const seen = sessionStorage.getItem("bmc_offer_15s");
    if (seen) return;
    const timer = setTimeout(() => {
      setOpen(true);
      sessionStorage.setItem("bmc_offer_15s", "1");
    }, 15000);
    return () => clearTimeout(timer);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 z-[65] sm:left-6 sm:right-auto sm:w-[370px]">
      <div className="relative overflow-hidden rounded-3xl border border-orange-400/40 bg-[#0b1b36]/95 p-5 text-white shadow-[0_20px_50px_rgba(0,0,0,0.55)] backdrop-blur-2xl">
        <button
          onClick={() => setOpen(false)}
          aria-label="Close offer"
          className="absolute right-3.5 top-3.5 rounded-full bg-white/10 p-1.5 text-blue-100 transition hover:bg-white/20"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400 ring-1 ring-orange-400/40">
            <Gift className="h-5 w-5" />
          </div>
          <div className="space-y-1.5 pr-4">
            <span className="inline-block rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
              First Order Offer
            </span>
            <h3 className="text-base font-extrabold text-white">
              Get ₹50 Off Your First Order
            </h3>
            <p className="text-xs leading-relaxed text-blue-100/85">
              Use code <strong className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-orange-300">WELCOME50</strong> at checkout or join our WhatsApp community for festive drops.
            </p>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            onClick={() => {
              navigator.clipboard?.writeText("WELCOME50");
              setOpen(false);
            }}
            className="flex-1 rounded-xl bg-orange-500 py-2 text-xs font-extrabold text-white shadow transition hover:bg-orange-600 hover:shadow-[0_0_20px_rgba(249,115,22,0.45)]"
          >
            Copy WELCOME50
          </button>
          <a
            href="https://wa.me/918953241907?text=Hi%20BuyMeCart%2C%20I%20would%20like%20to%20join%20the%20WhatsApp%20Community!"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-600/25 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-600/40"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp Club
          </a>
        </div>
      </div>
    </div>
  );
}
