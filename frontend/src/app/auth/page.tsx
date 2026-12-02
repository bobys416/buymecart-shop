"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck, UserCheck, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { UserProfile, useApp } from "@/context/AppContext";

export default function AuthPage() {
  const router = useRouter();
  const { setSession } = useApp();

  const [mode, setMode] = useState<"login" | "register" | "verify">("login");
  const [role, setRole] = useState<"customer" | "distributor">("customer");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [demoCodeHint, setDemoCodeHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setSession(res.access_token, res.user);
      if (res.user.role === "admin") router.push("/admin");
      else if (res.user.role === "distributor") router.push("/distributor");
      else router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ verification_code_demo: string }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          phone: phone || null,
          password,
          role,
          internal_partner_name: role === "distributor" ? partnerName || name : null,
        }),
      });
      setDemoCodeHint(res.verification_code_demo);
      setVerifyCode(res.verification_code_demo);
      setMode("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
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
      if (res.user.role === "distributor") router.push("/distributor");
      else router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (e: string, p: string) => {
    setMode("login");
    setEmail(e);
    setPassword(p);
    setError(null);
  };

  return (
    <div className="mx-auto max-w-md py-4 space-y-5">
      <div className="rounded-3xl border border-white/90 bg-white/80 p-6 shadow-2xl backdrop-blur-2xl space-y-5">
        <div className="flex flex-col items-center text-center">
          <img src="/buymecart-icon.jpg" alt="BuyMeCart" className="h-14 w-14 rounded-2xl shadow-md" />
          <h1 className="mt-3 text-xl font-extrabold text-slate-900">
            {mode === "login"
              ? "Sign in to BuyMeCart"
              : mode === "register"
              ? "Create Your Account"
              : "Verify Your Account"}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Secure JWT authentication · Role-isolated access
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mode === "login" ? "bg-blue-900 text-white shadow" : "text-slate-600"
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mode === "register" ? "bg-orange-500 text-white shadow" : "text-slate-600"
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-800 to-blue-900 py-3 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {loading ? "Signing in..." : "Login Securely"}
            </button>
          </form>
        )}

        {mode === "register" && (
          <form onSubmit={handleRegister} className="space-y-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full Name"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone Number"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 py-3 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              {loading ? "Registering..." : "Create Customer Account"}
            </button>
          </form>
        )}

        {mode === "verify" && (
          <form onSubmit={handleVerify} className="space-y-3">
            {demoCodeHint && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                Verification code (demo): <strong className="font-mono">{demoCodeHint}</strong>
              </div>
            )}
            <input
              required
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="Enter 6-digit verification code"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-center font-mono text-base tracking-widest outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white shadow-lg"
            >
              <UserCheck className="h-4 w-4" />
              {loading ? "Verifying..." : "Verify & Continue"}
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch<{ verification_code_demo: string }>("/api/auth/resend-otp", {
                  method: "POST",
                  body: JSON.stringify({ email }),
                });
                setDemoCodeHint(res.verification_code_demo);
                setVerifyCode(res.verification_code_demo);
              }}
              className="w-full rounded-xl border border-blue-200 bg-blue-50 py-2 text-xs font-bold text-blue-900"
            >
              Resend OTP Code
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
