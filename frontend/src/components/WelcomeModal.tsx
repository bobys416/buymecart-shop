"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";

export function WelcomeModal() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="relative z-40 border-b border-orange-400/30 bg-gradient-to-r from-orange-600 via-amber-600 to-orange-500 px-3 py-2 text-white">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 text-xs">
        <div className="flex flex-1 items-center justify-center gap-2 text-center font-bold">
          <Sparkles className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
          <span>
            Free 1-Day Delivery above ₹499 in Gorakhpur &amp; Lucknow · First Order Code:{" "}
            <strong className="rounded bg-black/25 px-1.5 py-0.5 font-mono">WELCOME50</strong>
          </span>
        </div>
        <button
          onClick={() => setDismissed(true)}
          aria-label="Dismiss announcement"
          className="rounded-full p-1 text-white/90 transition hover:bg-black/20"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
