"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck, UserCheck, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { UserProfile, useApp } from "@/context/AppContext";
import { CaptchaBox } from "@/components/CaptchaBox";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: { client_id: string; callback: (resp: { credential: string }) => void }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

function ShopperCartIllustration({ side }: { side: "left" | "right" }) {
  const isLeft = side === "left";
  return (
    <div className="hidden md:flex flex-col items-center justify-center rounded-3xl border border-orange-400/25 bg-[#0f2347]/75 p-5 text-center shadow-xl backdrop-blur-xl transition-transform duration-300 hover:-translate-y-1">
      <svg viewBox="0 0 220 210" className="h-44 w-44" aria-hidden="true">
        <defs>
          <linearGradient id={`bg-${side}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        <circle cx="110" cy="105" r="88" fill={`url(#bg-${side})`} />
        {/* Person */}
        <circle cx={isLeft ? 68 : 152} cy="62" r="16" fill="#fed7aa" />
        <path d={isLeft ? "M52 58 Q68 42 84 58" : "M136 58 Q152 42 168 58"} fill="#0f172a" />
        <rect x={isLeft ? 54 : 138} y="80" width="28" height="46" rx="12" fill="#f97316" />
        <line x1={isLeft ? 62 : 146} y1="126" x2={isLeft ? 56 : 140} y2="164" stroke="#93c5fd" strokeWidth="8" strokeLinecap="round" />
        <line x1={isLeft ? 74 : 158} y1="126" x2={isLeft ? 80 : 164} y2="164" stroke="#93c5fd" strokeWidth="8" strokeLinecap="round" />
        {/* Arm pushing cart */}
        <line x1={isLeft ? 78 : 142} y1="92" x2={isLeft ? 104 : 116} y2="104" stroke="#fed7aa" strokeWidth="7" strokeLinecap="round" />
        {/* Shopping Cart */}
        <path d="M98 100 L172 100 L162 142 L106 142 Z" fill="#ffffff" fillOpacity="0.92" stroke="#fb923c" strokeWidth="3" />
        <line x1="118" y1="100" x2="120" y2="142" stroke="#cbd5e1" strokeWidth="2" />
        <line x1="142" y1="100" x2="140" y2="142" stroke="#cbd5e1" strokeWidth="2" />
        <rect x="112" y="84" width="22" height="16" rx="4" fill="#fb923c" />
        <rect x="138" y="80" width="20" height="20" rx="4" fill="#10b981" />
        <circle cx="114" cy="158" r="8" fill="#fb923c" />
        <circle cx="154" cy="158" r="8" fill="#fb923c" />
      </svg>
      <div className="mt-2 text-xs font-extrabold text-white">
        {isLeft ? "Fresh Sweets & Pickles" : "1-Day Delivery"}
      </div>
      <div className="mt-0.5 text-[11px] text-orange-300 font-semibold">
        {isLeft ? "Curated Daily Batches" : "Gorakhpur & Lucknow"}
      </div>
    </div>
  );
}

export default function AuthPage() {
  const router = useRouter();
  const { setSession } = useApp();

  const [mode, setMode] = useState<"login" | "register" | "verify" | "forgot" | "reset">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [otpSeconds, setOtpSeconds] = useState(180);

  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [captchaRefresh, setCaptchaRefresh] = useState(0);

  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [msClientId, setMsClientId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ enabled: boolean; client_id: string | null; microsoft_enabled?: boolean; microsoft_client_id?: string | null }>(
      "/api/auth/google/config"
    )
      .then((res) => {
        if (res.enabled && res.client_id) setGoogleClientId(res.client_id);
        if (res.microsoft_enabled && res.microsoft_client_id) setMsClientId(res.microsoft_client_id);
      })
      .catch(() => {});

    // Handle Microsoft OAuth implicit redirect hash (#access_token=...)
    if (typeof window !== "undefined" && window.location.hash.includes("access_token=")) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const msToken = params.get("access_token");
      if (msToken) {
        window.history.replaceState(null, "", window.location.pathname);
        apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/microsoft", {
          method: "POST",
          body: JSON.stringify({ access_token: msToken }),
        })
          .then((res) => {
            setSession(res.access_token, res.user);
            router.push("/");
          })
          .catch((e) => setError(e instanceof Error ? e.message : "Microsoft sign-in failed"));
      }
    }
  }, [router, setSession]);

  useEffect(() => {
    if (!googleClientId || (mode !== "login" && mode !== "register")) return;
    const scriptId = "google-gsi-script";
    const initGsi = () => {
      const container = document.getElementById("google-signin-btn");
      if (!window.google || !container) return;
      container.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (resp) => {
          try {
            const res = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/google", {
              method: "POST",
              body: JSON.stringify({ id_token: resp.credential }),
            });
            setSession(res.access_token, res.user);
            router.push("/");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Google sign-in failed");
          }
        },
      });
      window.google.accounts.id.renderButton(container, { theme: "outline", size: "large", width: 300 });
    };

    if (!document.getElementById(scriptId)) {
      const s = document.createElement("script");
      s.id = scriptId;
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = initGsi;
      document.body.appendChild(s);
    } else {
      initGsi();
    }
  }, [googleClientId, mode, router, setSession]);

  useEffect(() => {
    if (mode !== "verify" && mode !== "reset") return;
    const t = setInterval(() => {
      setOtpSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [mode]);

  const fmtTimer = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  const handleMicrosoftLogin = () => {
    if (!msClientId) {
      setError("Add Microsoft Client ID in Admin Settings to activate Microsoft Sign-In.");
      return;
    }
    const redirectUri = encodeURIComponent(window.location.origin + "/auth");
    const authUrl = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${encodeURIComponent(msClientId)}&response_type=token&redirect_uri=${redirectUri}&scope=User.Read`;
    window.location.href = authUrl;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          captcha_token: captchaToken,
          captcha_answer: captchaAnswer,
        }),
      });
      setSession(res.access_token, res.user);
      if (res.user.role === "admin") router.push("/admin");
      else if (res.user.role === "distributor") router.push("/distributor");
      else router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setCaptchaRefresh((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; expires_in: number }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          phone: phone || null,
          password,
          role: "customer",
          captcha_token: captchaToken,
          captcha_answer: captchaAnswer,
        }),
      });
      setOtpSeconds(res.expires_in || 180);
      setInfoMsg(res.message);
      setMode("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
      setCaptchaRefresh((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/verify", {
        method: "POST",
        body: JSON.stringify({ email, code: verifyCode }),
      });
      setSession(res.access_token, res.user);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; expires_in: number }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({
          identifier: resetIdentifier,
          captcha_token: captchaToken,
          captcha_answer: captchaAnswer,
        }),
      });
      setOtpSeconds(res.expires_in || 180);
      setInfoMsg(res.message);
      setMode("reset");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
      setCaptchaRefresh((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          identifier: resetIdentifier,
          code: resetOtp,
          new_password: newPassword,
        }),
      });
      setInfoMsg(res.message);
      setMode("login");
      setCaptchaRefresh((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password reset failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl py-4">
      <div className="grid items-center gap-6 md:grid-cols-12">
        <div className="md:col-span-3">
          <ShopperCartIllustration side="left" />
        </div>

        <div className="md:col-span-6 rounded-3xl border border-orange-300/30 bg-[#0b1b36]/95 p-6 text-white shadow-2xl backdrop-blur-2xl space-y-5">
          <div className="flex flex-col items-center text-center">
            <img src="/buymecart-icon.jpg" alt="BuyMeCart" className="h-14 w-14 rounded-2xl shadow-md ring-2 ring-orange-400/60" />
            <h1 className="mt-3 text-xl font-extrabold text-white">
              {mode === "login"
                ? "Sign in to BuyMeCart"
                : mode === "register"
                ? "Create Your Account"
                : mode === "verify"
                ? "Verify Registration OTP"
                : mode === "forgot"
                ? "Forgot Password"
                : "Reset Password"}
            </h1>
            <p className="mt-1 text-xs text-blue-200/80">
              1-Day Delivery · Gorakhpur &amp; Lucknow
            </p>
          </div>

          {(mode === "login" || mode === "register") && (
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white/10 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setCaptchaRefresh((n) => n + 1);
                }}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  mode === "login" ? "bg-orange-500 text-white shadow" : "text-blue-100"
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                  setCaptchaRefresh((n) => n + 1);
                }}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  mode === "register" ? "bg-orange-500 text-white shadow" : "text-blue-100"
                }`}
              >
                Register
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-200">
              {infoMsg}
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="space-y-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
                placeholder="Email Address"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
                placeholder="Password"
              />
              <CaptchaBox
                refreshSignal={captchaRefresh}
                onChange={(t, a) => {
                  setCaptchaToken(t);
                  setCaptchaAnswer(a);
                }}
              />
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {loading ? "Signing in..." : "Login"}
              </button>
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => {
                    setMode("forgot");
                    setError(null);
                    setInfoMsg(null);
                    setCaptchaRefresh((n) => n + 1);
                  }}
                  className="text-xs font-bold text-orange-300 hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
            </form>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegister} className="space-y-3">
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile Number"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 chars)"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
              />
              <CaptchaBox
                refreshSignal={captchaRefresh}
                onChange={(t, a) => {
                  setCaptchaToken(t);
                  setCaptchaAnswer(a);
                }}
              />
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                {loading ? "Registering..." : "Create Customer Account"}
              </button>
            </form>
          )}

          {(mode === "login" || mode === "register") && (googleClientId || msClientId) && (
            <div className="border-t border-white/15 pt-4 text-center space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200/70">Or continue with</div>
              {googleClientId && <div id="google-signin-btn" className="flex justify-center" />}
              {msClientId && (
                <button
                  type="button"
                  onClick={handleMicrosoftLogin}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-[#17315e] px-4 py-2.5 text-xs font-extrabold text-white shadow hover:bg-[#1e407a]"
                >
                  Continue with Microsoft
                </button>
              )}
            </div>
          )}

          {mode === "verify" && (
            <form onSubmit={handleVerify} className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-orange-400/30 bg-orange-500/10 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-orange-300">
                  <ShieldCheck className="h-4 w-4" /> OTP Valid For
                </span>
                <span className="font-mono font-extrabold text-emerald-300">{fmtTimer(otpSeconds)}</span>
              </div>
              <input
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="Enter 6-digit OTP"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-center font-mono text-base tracking-widest text-slate-900 outline-none"
              />
              <button
                type="submit"
                disabled={loading || otpSeconds === 0}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white shadow-lg disabled:opacity-50"
              >
                <UserCheck className="h-4 w-4" />
                {loading ? "Verifying..." : "Verify & Continue"}
              </button>
              {otpSeconds === 0 ? (
                <div className="rounded-xl border border-orange-400/35 bg-orange-500/15 p-3 text-center space-y-2">
                  <div className="text-xs font-bold text-orange-200">
                    OTP expired (3 minutes complete). Do you want to resend a new OTP?
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setError(null);
                      const res = await apiFetch<{ message: string; expires_in: number }>("/api/auth/resend-otp", {
                        method: "POST",
                        body: JSON.stringify({ email }),
                      });
                      setOtpSeconds(res.expires_in || 180);
                      setInfoMsg(res.message);
                    }}
                    className="w-full rounded-xl bg-orange-500 py-2 text-xs font-extrabold text-white shadow hover:bg-orange-600"
                  >
                    Yes, Resend OTP
                  </button>
                </div>
              ) : (
                <div className="text-center text-[11px] text-blue-200/80">
                  Resend option will appear after 3 minutes ({fmtTimer(otpSeconds)} remaining).
                </div>
              )}
            </form>
          )}

          {mode === "forgot" && (
            <form onSubmit={handleForgot} className="space-y-3">
              <input
                required
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                placeholder="Registered Email or Mobile Number"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
              />
              <CaptchaBox
                refreshSignal={captchaRefresh}
                onChange={(t, a) => {
                  setCaptchaToken(t);
                  setCaptchaAnswer(a);
                }}
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-orange-500 py-3 text-sm font-extrabold text-white shadow-lg"
              >
                {loading ? "Sending OTP..." : "Send Reset OTP"}
              </button>
              <button
                type="button"
                onClick={() => setMode("login")}
                className="w-full text-center text-xs font-bold text-blue-200 hover:underline"
              >
                Back to Login
              </button>
            </form>
          )}

          {mode === "reset" && (
            <form onSubmit={handleResetPassword} className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-orange-400/30 bg-orange-500/10 px-3 py-2 text-xs">
                <span className="font-bold text-orange-300">Reset OTP Valid For</span>
                <span className="font-mono font-extrabold text-emerald-300">{fmtTimer(otpSeconds)}</span>
              </div>
              <input
                required
                value={resetOtp}
                onChange={(e) => setResetOtp(e.target.value)}
                placeholder="Enter 6-digit OTP"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-center font-mono text-base tracking-widest text-slate-900 outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New Password (min 6 chars)"
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 outline-none"
              />
              <button
                type="submit"
                disabled={loading || otpSeconds === 0}
                className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white shadow-lg disabled:opacity-50"
              >
                {loading ? "Resetting..." : "Reset Password & Login"}
              </button>
              {otpSeconds === 0 ? (
                <div className="rounded-xl border border-orange-400/35 bg-orange-500/15 p-3 text-center space-y-2">
                  <div className="text-xs font-bold text-orange-200">
                    OTP expired (3 minutes complete). Do you want to resend a new OTP?
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setError(null);
                      const res = await apiFetch<{ message: string; expires_in: number }>("/api/auth/resend-otp", {
                        method: "POST",
                        body: JSON.stringify({ email: resetIdentifier }),
                      });
                      setOtpSeconds(res.expires_in || 180);
                      setInfoMsg(res.message);
                    }}
                    className="w-full rounded-xl bg-orange-500 py-2 text-xs font-extrabold text-white shadow hover:bg-orange-600"
                  >
                    Yes, Resend OTP
                  </button>
                </div>
              ) : (
                <div className="text-center text-[11px] text-blue-200/80">
                  Resend option will appear after 3 minutes ({fmtTimer(otpSeconds)} remaining).
                </div>
              )}
            </form>
          )}
        </div>

        <div className="md:col-span-3">
          <ShopperCartIllustration side="right" />
        </div>
      </div>
    </div>
  );
}
