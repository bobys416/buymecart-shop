"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface CaptchaBoxProps {
  onChange: (token: string, answer: string) => void;
  refreshSignal?: number;
}

export function CaptchaBox({ onChange, refreshSignal = 0 }: CaptchaBoxProps) {
  const [captchaToken, setCaptchaToken] = useState("");
  const [svgUrl, setSvgUrl] = useState("");
  const [answer, setAnswer] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [loading, setLoading] = useState(false);

  const loadCaptcha = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ captcha_token: string; svg_data_url: string; expires_in: number }>(
        "/api/auth/captcha"
      );
      setCaptchaToken(res.captcha_token);
      setSvgUrl(res.svg_data_url);
      setAnswer("");
      setSecondsLeft(res.expires_in || 30);
      onChange(res.captcha_token, "");
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, [onChange]);

  useEffect(() => {
    loadCaptcha();
  }, [refreshSignal]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          loadCaptcha();
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [loadCaptcha]);

  return (
    <div className="rounded-2xl border border-blue-200/60 bg-slate-900/95 p-3 text-white space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1 font-bold text-orange-300">
          <ShieldCheck className="h-3.5 w-3.5" /> Security CAPTCHA
        </span>
        <span className={`font-mono font-bold ${secondsLeft <= 7 ? "text-rose-400" : "text-emerald-300"}`}>
          Refreshes in {secondsLeft}s
        </span>
      </div>

      <div className="flex items-center gap-2">
        {svgUrl ? (
          <img src={svgUrl} alt="CAPTCHA" className="h-12 w-40 rounded-xl border border-white/15 bg-[#071329]" />
        ) : (
          <div className="flex h-12 w-40 items-center justify-center rounded-xl bg-[#071329] text-[11px] text-blue-200">
            Loading...
          </div>
        )}
        <button
          type="button"
          onClick={loadCaptcha}
          disabled={loading}
          title="Refresh CAPTCHA"
          className="rounded-xl border border-white/15 bg-white/10 p-2.5 text-blue-100 hover:bg-white/20"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <input
        required
        value={answer}
        onChange={(e) => {
          const val = e.target.value.toUpperCase();
          setAnswer(val);
          onChange(captchaToken, val);
        }}
        placeholder="Enter 6-character code above"
        maxLength={6}
        className="w-full rounded-xl bg-white px-3 py-2 text-xs font-mono font-bold tracking-widest text-slate-900 outline-none focus:ring-2 focus:ring-orange-400"
      />
    </div>
  );
}
