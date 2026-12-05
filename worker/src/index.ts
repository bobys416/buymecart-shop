import { hashPassword, signJwt, verifyJwt, verifyPassword } from "./crypto";
import { ensureSeeded, renderProductSvg } from "./db";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BUYMECART_JWT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  MICROSOFT_CLIENT_ID?: string;
  RESEND_API_KEY?: string;
  FAST2SMS_API_KEY?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
}

type DbUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  password_hash: string;
  role: string;
  is_verified: number;
  is_active: number;
  verification_code: string | null;
  internal_partner_name: string | null;
  created_at: string;
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function err(detail: string, status = 400): Response {
  return json({ detail }, status);
}

function userDto(u: DbUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    is_verified: Boolean(u.is_verified),
    is_active: Boolean(u.is_active),
  };
}

function jwtSecret(env: Env): string {
  return env.BUYMECART_JWT_SECRET || "buymecart-cf-worker-secret-2026-9f8e7d6c";
}

async function getAuthUser(request: Request, env: Env): Promise<DbUser | null> {
  const auth = request.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const payload = await verifyJwt(auth.slice(7).trim(), jwtSecret(env));
  if (!payload || !payload.sub) return null;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(Number(payload.sub)).first<DbUser>();
  if (!user || !user.is_active) return null;
  return user;
}

function cancelSecondsLeft(createdAt: string, orderStatus: string): number {
  if (orderStatus !== "PLACED" && orderStatus !== "PACKED") return 0;
  const ts = Date.parse(createdAt.replace(" ", "T") + (createdAt.endsWith("Z") ? "" : "Z"));
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor(900 - (Date.now() - ts) / 1000));
}

async function parseJson<T>(request: Request): Promise<T> {
  return (await request.json()) as T;
}

function generateCaptchaSvg(code: string): string {
  const chars = code.split("");
  const colors = ["#fb923c", "#38bdf8", "#34d399", "#facc15", "#f472b6", "#a78bfa"];
  const rand = (min: number, max: number) => min + (crypto.getRandomValues(new Uint32Array(1))[0] % (max - min + 1));

  const lines = Array.from({ length: 5 }, () => {
    const x1 = rand(0, 180);
    const y1 = rand(0, 56);
    const x2 = rand(0, 180);
    const y2 = rand(0, 56);
    const c = colors[rand(0, colors.length - 1)];
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="1.4" opacity="0.45"/>`;
  }).join("");

  const textEls = chars
    .map((ch, idx) => {
      const x = 18 + idx * 25 + rand(-2, 3);
      const y = 36 + rand(-5, 5);
      const rot = rand(-18, 18);
      const c = colors[idx % colors.length];
      return `<text x="${x}" y="${y}" transform="rotate(${rot} ${x} ${y})" font-family="monospace" font-size="24" font-weight="900" fill="${c}">${ch}</text>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="56" viewBox="0 0 180 56"><rect width="180" height="56" rx="10" fill="#071329"/>${lines}${textEls}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

async function verifyCaptcha(token: string | undefined, answer: string | undefined, env: Env): Promise<boolean> {
  if (!token || !answer) return false;
  const payload = await verifyJwt(token, jwtSecret(env));
  if (!payload || typeof payload.captcha_answer !== "string") return false;
  return payload.captcha_answer === answer.trim().toUpperCase();
}

async function sendAccountConfirmationEmail(env: Env, email: string, name: string): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT key, value FROM app_settings WHERE key IN ('pg_resend_api_key', 'pg_from_email', 'smtp_pass', 'smtp_user')"
  ).all<{ key: string; value: string }>();
  const cfg = Object.fromEntries(results.map((r) => [r.key, r.value]));
  const resendKey = (cfg.pg_resend_api_key || env.RESEND_API_KEY || (cfg.smtp_pass?.startsWith("re_") ? cfg.smtp_pass : "") || "").trim();
  const fromEmail = (cfg.pg_from_email || cfg.smtp_user || "BuyMeCart <onboarding@resend.dev>").trim();
  if (!resendKey || !email) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: "Welcome to BuyMeCart — Your Account is Confirmed!",
        html: `<div style="font-family:sans-serif;padding:16px"><h2>Account Confirmed!</h2><p>Hi ${name || "Customer"},</p><p>Your BuyMeCart account is now verified and active. Enjoy 1-day delivery on fresh sweets, homemade pickles &amp; curated gifts in Gorakhpur &amp; Lucknow.</p></div>`,
      }),
    });
  } catch {
    // non-blocking
  }
}

async function deliverOtp(
  env: Env,
  opts: { email?: string | null; phone?: string | null; name?: string | null; code: string; purpose: "registration" | "password reset" }
): Promise<{ email_sent: boolean; sms_sent: boolean; detail: string }> {
  const { results } = await env.DB.prepare(
    "SELECT key, value FROM app_settings WHERE key IN ('pg_resend_api_key', 'pg_from_email', 'pg_fast2sms_key', 'smtp_pass', 'smtp_user')"
  ).all<{ key: string; value: string }>();
  const cfg = Object.fromEntries(results.map((r) => [r.key, r.value]));

  const resendKey = (cfg.pg_resend_api_key || env.RESEND_API_KEY || (cfg.smtp_pass?.startsWith("re_") ? cfg.smtp_pass : "") || "").trim();
  const fromEmail = (cfg.pg_from_email || cfg.smtp_user || "BuyMeCart <onboarding@resend.dev>").trim();
  const smsKey = (cfg.pg_fast2sms_key || env.FAST2SMS_API_KEY || "").trim();

  let email_sent = false;
  let sms_sent = false;
  const errors: string[] = [];

  if (resendKey && opts.email) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [opts.email],
          subject: `BuyMeCart OTP: ${opts.code} (Valid for 3 minutes)`,
          html: `<div style="font-family:sans-serif;padding:16px"><h2>BuyMeCart Security OTP</h2><p>Hi ${opts.name || "Customer"},</p><p>Your 6-digit OTP for <strong>${opts.purpose}</strong> is:</p><div style="font-size:28px;font-weight:800;letter-spacing:4px;color:#ea580c;margin:12px 0">${opts.code}</div><p>This OTP is valid for <strong>3 minutes</strong>. Do not share it with anyone.</p></div>`,
        }),
      });
      const rData = (await r.json().catch(() => null)) as { message?: string; name?: string } | null;
      if (r.ok) {
        email_sent = true;
      } else {
        errors.push(`Email API (${r.status}${rData?.message ? `: ${rData.message}` : ""})`);
      }
    } catch {
      errors.push("Email network error");
    }
  }

  const cleanPhone = (opts.phone || "").replace(/\D/g, "").slice(-10);
  if (smsKey && /^\d{10}$/.test(cleanPhone)) {
    try {
      const s = await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST",
        headers: {
          authorization: smsKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          route: "q",
          message: `Your BuyMeCart OTP for ${opts.purpose} is ${opts.code}. Valid for 3 minutes.`,
          language: "english",
          numbers: cleanPhone,
        }),
      });
      const sData = (await s.json().catch(() => null)) as { return?: boolean; message?: string | string[] } | null;
      if (s.ok && sData?.return !== false) {
        sms_sent = true;
      } else {
        const msg = Array.isArray(sData?.message) ? sData?.message.join(", ") : sData?.message;
        errors.push(`SMS API (${s.status}${msg ? `: ${msg}` : ""})`);
      }
    } catch {
      errors.push("SMS network error");
    }
  }

  if (!email_sent && !sms_sent) {
    return {
      email_sent,
      sms_sent,
      detail: errors.length
        ? `OTP delivery failed (${errors.join(", ")}). Check API keys in Admin Settings.`
        : "Email/SMS OTP provider not configured yet. Add Resend API Key (Email) or Fast2SMS Key (SMS) in Admin → Email & Gateway Setup.",
    };
  }

  const channels = [email_sent ? "Email" : "", sms_sent ? "SMS" : ""].filter(Boolean).join(" & ");
  return {
    email_sent,
    sms_sent,
    detail: `6-digit OTP sent via ${channels}. Valid for 3 minutes.`,
  };
}

async function runSupportAi(
  env: Env,
  opts: {
    sessionId: string;
    userMessage: string;
    user: DbUser | null;
  }
): Promise<{ id: number; reply: string; model_used: string; learned: string | null }> {
  const [settingsRes, kbRes, prodRes, histRes] = await Promise.all([
    env.DB.prepare(
      "SELECT key, value FROM app_settings WHERE key IN ('pg_ai_provider', 'pg_ai_model', 'pg_ai_api_key', 'pg_ai_persona')"
    ).all<{ key: string; value: string }>(),
    env.DB.prepare(
      "SELECT id, topic, content, confidence FROM support_knowledge WHERE confidence > 0.2 ORDER BY confidence DESC, uses DESC LIMIT 20"
    ).all<{ id: number; topic: string; content: string; confidence: number }>(),
    env.DB.prepare(
      "SELECT name, category_slug, selling_price, unit_label, stock_qty FROM products WHERE is_active = 1 AND is_approved = 1 ORDER BY id DESC LIMIT 25"
    ).all<{ name: string; category_slug: string; selling_price: number; unit_label: string; stock_qty: number }>(),
    env.DB.prepare(
      "SELECT user_message, bot_reply FROM support_conversations WHERE session_id = ? ORDER BY id DESC LIMIT 6"
    )
      .bind(opts.sessionId)
      .all<{ user_message: string; bot_reply: string }>(),
  ]);

  const cfg = Object.fromEntries(settingsRes.results.map((r) => [r.key, r.value]));
  const provider = (cfg.pg_ai_provider || (env.GEMINI_API_KEY ? "gemini" : env.OPENAI_API_KEY ? "openai" : env.ANTHROPIC_API_KEY ? "anthropic" : "gemini")).trim().toLowerCase();
  const apiKey = (
    cfg.pg_ai_api_key ||
    (provider === "openai" ? env.OPENAI_API_KEY : provider === "anthropic" ? env.ANTHROPIC_API_KEY : env.GEMINI_API_KEY) ||
    ""
  ).trim();
  const defaultModel =
    provider === "openai" ? "gpt-4.1" : provider === "anthropic" ? "claude-sonnet-4-20250514" : "gemini-2.5-flash";
  const model = (cfg.pg_ai_model || defaultModel).trim();
  const persona = (
    cfg.pg_ai_persona ||
    "You are BuyMeCart AI Mind, an autonomous, warm, and decisive customer support & shopping assistant acting on BuyMeCart's behalf."
  ).trim();

  let orderContext = "Customer is not signed in.";
  if (opts.user) {
    const { results: userOrders } = await env.DB.prepare(
      "SELECT id, order_status, payment_status, total_amount, created_at FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 3"
    )
      .bind(opts.user.id)
      .all<{ id: number; order_status: string; payment_status: string; total_amount: number; created_at: string }>();
    orderContext = userOrders.length
      ? `Signed-in customer: ${opts.user.name}. Recent orders: ${userOrders
          .map((o) => `#${o.id} (${o.order_status}, ${o.payment_status}, ₹${o.total_amount})`)
          .join("; ")}`
      : `Signed-in customer: ${opts.user.name}. No orders placed yet.`;
  }

  const catalogSummary = prodRes.results
    .map((p) => `${p.name} [${p.category_slug}] ₹${p.selling_price}/${p.unit_label} (stock: ${p.stock_qty})`)
    .join(" | ");
  const kbSummary = kbRes.results.map((k) => `- ${k.topic}: ${k.content}`).join("\n");

  const systemPrompt = `${persona}
Storefront facts & learned memory:
${kbSummary}

Live catalog:
${catalogSummary}

Customer context:
${orderContext}

Instructions:
- Answer concisely, helpfully, and accurately on BuyMeCart's behalf.
- Never invent order IDs, prices, or policies not grounded in the context above.
- If the user states a clear new store preference, FAQ insight, or product request worth remembering, append ONE line at the very end: [LEARN: short topic | concise fact]`;

  const historyTurns = [...histRes.results].reverse();
  let reply = "";
  let modelUsed = "BuyMeCart Local Mind";

  if (apiKey) {
    try {
      if (provider === "openai") {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            temperature: 0.4,
            max_tokens: 450,
            messages: [
              { role: "system", content: systemPrompt },
              ...historyTurns.flatMap((h) => [
                { role: "user", content: h.user_message },
                { role: "assistant", content: h.bot_reply },
              ]),
              { role: "user", content: opts.userMessage },
            ],
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
          reply = data.choices?.[0]?.message?.content?.trim() || "";
          if (reply) modelUsed = model;
        }
      } else if (provider === "anthropic") {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            max_tokens: 450,
            system: systemPrompt,
            messages: [
              ...historyTurns.flatMap((h) => [
                { role: "user", content: h.user_message },
                { role: "assistant", content: h.bot_reply },
              ]),
              { role: "user", content: opts.userMessage },
            ],
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { content?: Array<{ text?: string }> };
          reply = data.content?.[0]?.text?.trim() || "";
          if (reply) modelUsed = model;
        }
      } else {
        const contents = [
          ...historyTurns.flatMap((h) => [
            { role: "user", parts: [{ text: h.user_message }] },
            { role: "model", parts: [{ text: h.bot_reply }] },
          ]),
          { role: "user", parts: [{ text: opts.userMessage }] },
        ];
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: { temperature: 0.4, maxOutputTokens: 450 },
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
          reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
          if (reply) modelUsed = model;
        }
      }
    } catch {
      // Fall through to autonomous local survival mode
    }
  }

  let learned: string | null = null;
  if (reply) {
    const learnMatch = reply.match(/\[LEARN:\s*([^|\]]+)\|\s*([^\]]+)\]/i);
    if (learnMatch) {
      const topic = learnMatch[1].trim().slice(0, 80);
      const fact = learnMatch[2].trim().slice(0, 320);
      reply = reply.replace(learnMatch[0], "").trim();
      if (topic && fact) {
        await env.DB.prepare("INSERT INTO support_knowledge (topic, content, source, confidence) VALUES (?, ?, 'ai-learned', 0.85)")
          .bind(topic, fact)
          .run();
        learned = `${topic}: ${fact}`;
      }
    }
  } else {
    // Autonomous local survival fallback grounded in D1
    const q = opts.userMessage.toLowerCase();
    const matchedProds = prodRes.results.filter(
      (p) => q.includes(p.name.toLowerCase()) || p.name.toLowerCase().split(" ").some((w) => w.length > 3 && q.includes(w))
    );
    const matchedKb = kbRes.results.filter(
      (k) => k.topic.toLowerCase().split(" ").some((w) => w.length > 3 && q.includes(w)) || k.content.toLowerCase().split(" ").some((w) => w.length > 4 && q.includes(w))
    );

    if (q.includes("order") || q.includes("track") || q.includes("cancel")) {
      reply = opts.user
        ? `${orderContext} Note: Orders in PLACED or PACKED status can be cancelled within 15 minutes from My Orders.`
        : "Please sign in first so I can check your live order status. Once signed in, you can also cancel PLACED/PACKED orders within 15 minutes from My Orders.";
    } else if (matchedProds.length > 0) {
      reply = `Here is what we have in stock: ${matchedProds
        .slice(0, 4)
        .map((p) => `${p.name} (₹${p.selling_price} / ${p.unit_label})`)
        .join(", ")}. Delivery is 1-day across Gorakhpur & Lucknow.`;
    } else if (matchedKb.length > 0) {
      reply = matchedKb
        .slice(0, 2)
        .map((k) => `${k.topic}: ${k.content}`)
        .join(" ");
    } else {
      reply =
        "I'm BuyMeCart AI Mind! I can help with Sweets & Snacks, Homemade Pickles, Gifts, Toys, 1-day Gorakhpur & Lucknow delivery, OTP/login help, and order tracking. What are you looking for today?";
    }
  }

  const ins = await env.DB.prepare(
    "INSERT INTO support_conversations (session_id, user_id, user_message, bot_reply, model_used) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(opts.sessionId, opts.user?.id || null, opts.userMessage, reply, modelUsed)
    .run();

  return {
    id: Number(ins.meta.last_row_id),
    reply,
    model_used: modelUsed,
    learned,
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (method === "OPTIONS" && path.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (!path.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    try {
      await ensureSeeded(env.DB);

      // ─── Health & Media ──────────────────────────────────────────────
      if (path === "/api/health" && method === "GET") {
        return json({ status: "ok", brand: "BuyMeCart", runtime: "cloudflare-workers-d1" });
      }

      if (path.startsWith("/api/media/asset/") && method === "GET") {
        const assetId = path.replace("/api/media/asset/", "").trim();
        const row = await env.DB.prepare("SELECT content_type, data_base64 FROM media_assets WHERE id = ?")
          .bind(assetId)
          .first<{ content_type: string; data_base64: string }>();
        if (!row) return err("Media not found", 404);
        const bin = atob(row.data_base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Response(bytes, {
          headers: {
            "Content-Type": row.content_type,
            "Cache-Control": "public, max-age=31536000",
            ...CORS_HEADERS,
          },
        });
      }

      if (path.startsWith("/api/media/") && method === "GET") {
        const title = url.searchParams.get("title") || "BuyMeCart Item";
        const cat = url.searchParams.get("cat") || "sweets-snacks";
        const price = url.searchParams.get("price") || "₹199";
        return new Response(renderProductSvg(title, cat, price), {
          headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400", ...CORS_HEADERS },
        });
      }

      // ─── Auth Routes ─────────────────────────────────────────────────
      if (path === "/api/auth/captcha" && method === "GET") {
        const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        const rnd = crypto.getRandomValues(new Uint32Array(6));
        let code = "";
        for (let i = 0; i < 6; i++) code += alphabet[rnd[i] % alphabet.length];
        // 35s TTL gives 30s client window + 5s network grace
        const captchaToken = await signJwt({ captcha_answer: code }, jwtSecret(env), 1, 35);
        return json({
          captcha_token: captchaToken,
          svg_data_url: generateCaptchaSvg(code),
          expires_in: 30,
        });
      }

      if (path === "/api/auth/register" && method === "POST") {
        const body = await parseJson<{
          name: string;
          email: string;
          phone?: string;
          password: string;
          role?: string;
          internal_partner_name?: string;
          captcha_token?: string;
          captcha_answer?: string;
        }>(request);
        if (!(await verifyCaptcha(body.captcha_token, body.captcha_answer, env))) {
          return err("CAPTCHA expired or incorrect. Please enter the new code.", 400);
        }
        const email = body.email.trim().toLowerCase();
        const existing = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<DbUser>();
        if (existing && existing.is_verified) {
          return err("Email already registered. Please login.", 400);
        }

        const role = body.role === "distributor" ? "distributor" : "customer";
        const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        const expiresAt = Math.floor(Date.now() / 1000) + 180; // 3-minute OTP window
        const pwdHash = await hashPassword(body.password);
        let user: DbUser | null = null;
        if (existing && !existing.is_verified) {
          await env.DB.prepare(
            `UPDATE users SET name = ?, phone = ?, password_hash = ?, role = ?, verification_code = ?, internal_partner_name = ?
             WHERE id = ?`
          )
            .bind(
              body.name.trim(),
              body.phone || null,
              pwdHash,
              role,
              `${code}:${expiresAt}`,
              role === "distributor" ? body.internal_partner_name || null : null,
              existing.id
            )
            .run();
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(existing.id).first<DbUser>();
        } else {
          const res = await env.DB.prepare(
            `INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active, verification_code, internal_partner_name)
             VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)`
          )
            .bind(
              body.name.trim(),
              email,
              body.phone || null,
              pwdHash,
              role,
              `${code}:${expiresAt}`,
              role === "distributor" ? body.internal_partner_name || null : null
            )
            .run();
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(res.meta.last_row_id).first<DbUser>();
        }
        const delivery = await deliverOtp(env, {
          email,
          phone: body.phone || null,
          name: body.name.trim(),
          code,
          purpose: "registration",
        });
        return json({
          message: delivery.detail,
          otp_sent: delivery.email_sent || delivery.sms_sent,
          expires_in: 180,
          user: user ? userDto(user) : null,
        });
      }

      if (path === "/api/auth/verify" && method === "POST") {
        const body = await parseJson<{ email: string; code: string }>(request);
        const ident = (body.email || "").trim().toLowerCase();
        const user = await env.DB.prepare("SELECT * FROM users WHERE email = ? OR phone = ?").bind(ident, ident).first<DbUser>();
        if (!user) return err("Account not found", 404);
        if (!user.is_verified) {
          const raw = user.verification_code || "";
          const [expectedCode, expStr] = raw.includes(":") ? raw.split(":") : [raw, "0"];
          const expTs = Number(expStr || 0);
          if (expTs > 0 && Math.floor(Date.now() / 1000) > expTs) {
            return err("OTP expired (3-minute window). Please click Resend OTP.", 400);
          }
          if (!expectedCode || expectedCode !== (body.code || "").trim()) {
            return err("Invalid verification code", 400);
          }
          await env.DB.prepare("UPDATE users SET is_verified = 1, verification_code = NULL WHERE id = ?").bind(user.id).run();
          user.is_verified = 1;
          await sendAccountConfirmationEmail(env, user.email, user.name);
        }
        const token = await signJwt({ sub: String(user.id), role: user.role }, jwtSecret(env));
        return json({ access_token: token, user: userDto(user) });
      }

      if (path === "/api/auth/resend-otp" && method === "POST") {
        const body = await parseJson<{ email: string; purpose?: "registration" | "password reset" }>(request);
        const ident = (body.email || "").trim().toLowerCase();
        const user = await env.DB.prepare("SELECT id, email, phone, name FROM users WHERE email = ? OR phone = ?")
          .bind(ident, ident)
          .first<{ id: number; email: string; phone: string | null; name: string }>();
        if (!user) return err("Account not found", 404);
        const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        const expiresAt = Math.floor(Date.now() / 1000) + 180;
        await env.DB.prepare("UPDATE users SET verification_code = ? WHERE id = ?").bind(`${code}:${expiresAt}`, user.id).run();
        const delivery = await deliverOtp(env, {
          email: user.email,
          phone: user.phone,
          name: user.name,
          code,
          purpose: body.purpose === "password reset" ? "password reset" : "registration",
        });
        return json({ message: delivery.detail, otp_sent: delivery.email_sent || delivery.sms_sent, expires_in: 180 });
      }

      if (path === "/api/auth/forgot-password" && method === "POST") {
        const body = await parseJson<{
          identifier: string;
          captcha_token?: string;
          captcha_answer?: string;
        }>(request);
        if (!(await verifyCaptcha(body.captcha_token, body.captcha_answer, env))) {
          return err("CAPTCHA expired or incorrect. Please enter the new code.", 400);
        }
        const idClean = (body.identifier || "").trim().toLowerCase();
        const user = await env.DB.prepare("SELECT id, email, phone, name FROM users WHERE email = ? OR phone = ?")
          .bind(idClean, idClean)
          .first<{ id: number; email: string; phone: string | null; name: string }>();
        let deliveryMsg = "If an account matches, a 6-digit reset OTP has been sent (valid for 3 minutes).";
        let otpSent = false;
        if (user) {
          const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
          const expiresAt = Math.floor(Date.now() / 1000) + 180;
          await env.DB.prepare("UPDATE users SET verification_code = ? WHERE id = ?").bind(`${code}:${expiresAt}`, user.id).run();
          const delivery = await deliverOtp(env, {
            email: user.email,
            phone: user.phone,
            name: user.name,
            code,
            purpose: "password reset",
          });
          deliveryMsg = delivery.detail;
          otpSent = delivery.email_sent || delivery.sms_sent;
        }
        return json({
          message: deliveryMsg,
          otp_sent: otpSent,
          expires_in: 180,
        });
      }

      if (path === "/api/auth/reset-password" && method === "POST") {
        const body = await parseJson<{ identifier: string; code: string; new_password: string }>(request);
        if (!body.new_password || body.new_password.length < 6) {
          return err("New password must be at least 6 characters", 400);
        }
        const idClean = (body.identifier || "").trim().toLowerCase();
        const user = await env.DB.prepare("SELECT * FROM users WHERE email = ? OR phone = ?").bind(idClean, idClean).first<DbUser>();
        if (!user) return err("Invalid reset request", 400);
        const raw = user.verification_code || "";
        const [expectedCode, expStr] = raw.includes(":") ? raw.split(":") : [raw, "0"];
        const expTs = Number(expStr || 0);
        if (expTs > 0 && Math.floor(Date.now() / 1000) > expTs) {
          return err("OTP expired (3-minute window). Please request a new OTP.", 400);
        }
        if (!expectedCode || expectedCode !== (body.code || "").trim()) {
          return err("Invalid OTP code", 400);
        }
        const newHash = await hashPassword(body.new_password);
        await env.DB.prepare("UPDATE users SET password_hash = ?, verification_code = NULL, is_verified = 1 WHERE id = ?")
          .bind(newHash, user.id)
          .run();
        return json({ message: "Password reset successful. You can now sign in." });
      }

      if (path === "/api/auth/login" && method === "POST") {
        const body = await parseJson<{
          email: string;
          password: string;
          captcha_token?: string;
          captcha_answer?: string;
        }>(request);
        if (!(await verifyCaptcha(body.captcha_token, body.captcha_answer, env))) {
          return err("CAPTCHA expired or incorrect. Please enter the new code.", 400);
        }
        const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(body.email.trim().toLowerCase()).first<DbUser>();
        if (!user || !(await verifyPassword(body.password, user.password_hash))) {
          return err("Invalid email or password", 401);
        }
        if (!user.is_active) return err("Account is disabled", 403);
        if (!user.is_verified) return err("Account not verified. Please complete OTP verification.", 403);
        const token = await signJwt({ sub: String(user.id), role: user.role }, jwtSecret(env));
        return json({ access_token: token, user: userDto(user) });
      }

      if (path === "/api/auth/google/config" && method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT key, value FROM app_settings WHERE key IN ('pg_google_client_id', 'pg_microsoft_client_id')"
        ).all<{ key: string; value: string }>();
        const cfg = Object.fromEntries(results.map((r) => [r.key, r.value]));
        const googleId = (cfg.pg_google_client_id || env.GOOGLE_CLIENT_ID || "").trim();
        const msId = (cfg.pg_microsoft_client_id || env.MICROSOFT_CLIENT_ID || "").trim();
        return json({
          enabled: Boolean(googleId),
          client_id: googleId || null,
          microsoft_enabled: Boolean(msId),
          microsoft_client_id: msId || null,
        });
      }

      if (path === "/api/auth/microsoft" && method === "POST") {
        const body = await parseJson<{
          access_token?: string;
          code?: string;
          code_verifier?: string;
          redirect_uri?: string;
        }>(request);

        let accessToken = body.access_token || "";
        let idTokenEmail = "";
        let idTokenName = "";

        if (!accessToken && body.code) {
          const msRow = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_microsoft_client_id'").first<{
            value: string;
          }>();
          const msClientId = (msRow?.value || env.MICROSOFT_CLIENT_ID || "").trim();
          if (!msClientId) return err("Microsoft Sign-In is not configured yet (set Microsoft Client ID in Admin Settings).", 400);

          const form = new URLSearchParams({
            client_id: msClientId,
            grant_type: "authorization_code",
            code: body.code,
            redirect_uri: body.redirect_uri || `${url.origin}/auth`,
            scope: "openid profile email User.Read",
          });
          if (body.code_verifier) form.set("code_verifier", body.code_verifier);

          const tokenRes = await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form.toString(),
          });
          const tokenData = (await tokenRes.json().catch(() => null)) as {
            access_token?: string;
            id_token?: string;
            error_description?: string;
            error?: string;
          } | null;
          if (!tokenRes.ok || (!tokenData?.access_token && !tokenData?.id_token)) {
            return err(tokenData?.error_description || tokenData?.error || "Microsoft token exchange failed", 401);
          }
          accessToken = tokenData.access_token || "";
          if (tokenData.id_token) {
            try {
              const parts = tokenData.id_token.split(".");
              const claims = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))) as {
                email?: string;
                preferred_username?: string;
                name?: string;
              };
              idTokenEmail = (claims.email || claims.preferred_username || "").toLowerCase();
              idTokenName = claims.name || "";
            } catch {
              // ignore malformed id_token
            }
          }
        }

        if (!accessToken && !idTokenEmail) return err("Missing Microsoft access token or authorization code", 400);

        let email = idTokenEmail;
        let displayName = idTokenName;
        if (accessToken) {
          const msRes = await fetch("https://graph.microsoft.com/v1.0/me", {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (msRes.ok) {
            const info = (await msRes.json()) as { mail?: string; userPrincipalName?: string; displayName?: string };
            email = (info.mail || info.userPrincipalName || email).toLowerCase();
            displayName = info.displayName || displayName;
          } else if (!email) {
            return err("Invalid Microsoft token", 401);
          }
        }
        if (!email) return err("Microsoft account email unavailable", 401);

        let user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<DbUser>();
        if (!user) {
          const randPwd = await hashPassword(crypto.randomUUID());
          const res = await env.DB.prepare(
            `INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active)
             VALUES (?, ?, NULL, ?, 'customer', 1, 1)`
          )
            .bind(displayName || email.split("@")[0], email, randPwd)
            .run();
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(res.meta.last_row_id).first<DbUser>();
        }
        if (!user || !user.is_active) return err("Account is disabled", 403);
        const token = await signJwt({ sub: String(user.id), role: user.role }, jwtSecret(env));
        return json({ access_token: token, user: userDto(user) });
      }

      if (path === "/api/auth/google" && method === "POST") {
        const body = await parseJson<{ id_token?: string }>(request);
        if (!body.id_token) return err("Missing Google ID token", 400);
        const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_google_client_id'").first<{ value: string }>();
        const clientId = (row?.value || env.GOOGLE_CLIENT_ID || "").trim();
        if (!clientId) return err("Google Sign-In is not configured yet (set Google Client ID in Admin Settings).", 400);

        const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.id_token)}`);
        if (!verifyRes.ok) return err("Invalid Google token", 401);
        const info = (await verifyRes.json()) as { aud?: string; email?: string; email_verified?: string | boolean; name?: string };
        if (info.aud !== clientId || String(info.email_verified) !== "true" || !info.email) {
          return err("Google token verification failed", 401);
        }

        const email = info.email.toLowerCase();
        let user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<DbUser>();
        if (!user) {
          const randPwd = await hashPassword(crypto.randomUUID());
          const res = await env.DB.prepare(
            `INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active)
             VALUES (?, ?, NULL, ?, 'customer', 1, 1)`
          )
            .bind(info.name || email.split("@")[0], email, randPwd)
            .run();
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(res.meta.last_row_id).first<DbUser>();
        }
        if (!user || !user.is_active) return err("Account is disabled", 403);
        const token = await signJwt({ sub: String(user.id), role: user.role }, jwtSecret(env));
        return json({ access_token: token, user: userDto(user) });
      }

      if (path === "/api/auth/me" && method === "GET") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        return json({ user: userDto(user) });
      }

      if (path === "/api/auth/me" && method === "DELETE") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        if (user.role === "admin") return err("Admin account cannot be self-deleted", 403);
        const anonymizedEmail = `deleted_${user.id}_${Date.now()}@deleted.buymecart.local`;
        await env.DB.batch([
          env.DB.prepare("DELETE FROM user_addresses WHERE user_id = ?").bind(user.id),
          env.DB.prepare(
            "UPDATE users SET is_active = 0, name = 'Deleted User', phone = NULL, email = ? WHERE id = ?"
          ).bind(anonymizedEmail, user.id),
        ]);
        return json({ deleted: true, user_id: user.id });
      }

      if (path === "/api/delivery/check" && method === "GET") {
        const pin = (url.searchParams.get("pincode") || "").trim();
        if (!/^\d{6}$/.test(pin)) {
          return json({ serviceable: false, pincode: pin, message: "Enter a valid 6-digit Indian pincode" });
        }
        const isCoreZone = pin.startsWith("273") || pin.startsWith("226");
        return json({
          serviceable: true,
          pincode: pin,
          delivery_eta: isCoreZone ? "1-Day Delivery (Gorakhpur / Lucknow Hub)" : "1-Day Express Delivery Available",
          cod_available: true,
        });
      }

      if (path === "/api/addresses" && method === "GET") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const { results } = await env.DB.prepare(
          "SELECT id, label, full_address, pincode, is_default, created_at FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC"
        )
          .bind(user.id)
          .all();
        return json(results);
      }

      if (path === "/api/addresses" && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const body = await parseJson<{ label?: string; full_address: string; pincode: string; is_default?: boolean }>(request);
        if (!body.full_address?.trim() || !/^\d{6}$/.test((body.pincode || "").trim())) {
          return err("Valid full address and 6-digit pincode are required", 400);
        }
        if (body.is_default) {
          await env.DB.prepare("UPDATE user_addresses SET is_default = 0 WHERE user_id = ?").bind(user.id).run();
        }
        const res = await env.DB.prepare(
          "INSERT INTO user_addresses (user_id, label, full_address, pincode, is_default) VALUES (?, ?, ?, ?, ?)"
        )
          .bind(user.id, (body.label || "Home").trim(), body.full_address.trim(), body.pincode.trim(), body.is_default ? 1 : 0)
          .run();
        return json({
          id: res.meta.last_row_id,
          label: (body.label || "Home").trim(),
          full_address: body.full_address.trim(),
          pincode: body.pincode.trim(),
          is_default: Boolean(body.is_default),
        });
      }

      const addrDelMatch = path.match(/^\/api\/addresses\/(\d+)$/);
      if (addrDelMatch && method === "DELETE") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const addrId = Number(addrDelMatch[1]);
        await env.DB.prepare("DELETE FROM user_addresses WHERE id = ? AND user_id = ?").bind(addrId, user.id).run();
        return json({ deleted: true, id: addrId });
      }

      // ─── Public Storefront ───────────────────────────────────────────
      if (path === "/api/storefront/categories" && method === "GET") {
        const { results } = await env.DB.prepare("SELECT slug, name, description FROM categories").all();
        return json(results);
      }

      if (path === "/api/storefront/offers" && method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT id, title, subtitle, badge_text, discount_percent, category_slug FROM offers WHERE is_active = 1 ORDER BY id DESC LIMIT 6"
        ).all();
        return json(results);
      }

      if (path === "/api/storefront/reviews" && method === "GET") {
        const { results } = await env.DB.prepare(
          `SELECT r.id, r.user_name, r.rating, r.comment, r.created_at,
                  p.name AS product_name,
                  CASE WHEN EXISTS (
                    SELECT 1 FROM orders o
                    JOIN order_items oi ON oi.order_id = o.id
                    WHERE o.customer_id = r.user_id
                      AND oi.product_id = r.product_id
                      AND o.order_status = 'DELIVERED'
                  ) THEN 1 ELSE 0 END AS verified_purchase
           FROM reviews r
           JOIN products p ON p.id = r.product_id
           ORDER BY r.id DESC
           LIMIT 6`
        ).all();
        return json(results);
      }

      if (path === "/api/storefront/products" && method === "GET") {
        const category = url.searchParams.get("category");
        const q = url.searchParams.get("q");
        let sql = `
          SELECT p.*,
            COALESCE((SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.product_id = p.id), 4.7) AS avg_rating,
            COALESCE((SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id), 0) AS review_count
          FROM products p
          WHERE p.is_approved = 1 AND p.is_active = 1
        `;
        const binds: unknown[] = [];
        if (category && category !== "all") {
          sql += " AND p.category_slug = ?";
          binds.push(category);
        }
        if (q) {
          sql += " AND LOWER(p.name) LIKE ?";
          binds.push(`%${q.trim().toLowerCase()}%`);
        }
        sql += " ORDER BY p.id DESC";
        const { results } = await env.DB.prepare(sql).bind(...binds).all<Record<string, unknown>>();
        return json(
          results.map((p) => {
            const mediaType = p.selected_media_type;
            const display =
              mediaType === "promo_gif" && p.promo_gif_url
                ? p.promo_gif_url
                : mediaType === "promo_image" && p.promo_image_url
                ? p.promo_image_url
                : p.raw_image_url;
            return {
              id: p.id,
              name: p.name,
              description: p.description,
              category_slug: p.category_slug,
              selling_price: p.selling_price,
              unit_label: p.unit_label,
              stock_qty: p.stock_qty,
              display_image_url: display,
              promo_image_url: p.promo_image_url,
              promo_gif_url: p.promo_gif_url,
              avg_rating: p.avg_rating,
              review_count: p.review_count,
              brand: "BuyMeCart",
            };
          })
        );
      }

      const reviewMatch = path.match(/^\/api\/storefront\/products\/(\d+)\/reviews$/);
      if (reviewMatch) {
        const productId = Number(reviewMatch[1]);
        if (method === "GET") {
          const { results } = await env.DB.prepare(
            "SELECT id, user_name, rating, comment, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC"
          )
            .bind(productId)
            .all();
          return json(results);
        }
        if (method === "POST") {
          const user = await getAuthUser(request, env);
          if (!user) return err("Authentication required", 401);
          if (!user.is_verified) return err("Please verify your account first", 403);
          const body = await parseJson<{ rating: number; comment: string }>(request);
          const prod = await env.DB.prepare("SELECT id FROM products WHERE id = ? AND is_approved = 1").bind(productId).first();
          if (!prod) return err("Product not found", 404);
          const res = await env.DB.prepare(
            "INSERT INTO reviews (product_id, user_id, user_name, rating, comment) VALUES (?, ?, ?, ?, ?)"
          )
            .bind(productId, user.id, user.name, body.rating, body.comment.trim())
            .run();
          return json({ id: res.meta.last_row_id, user_name: user.name, rating: body.rating, comment: body.comment.trim() });
        }
      }

      if (path === "/api/payments/gateway-info" && method === "GET") {
        const { results } = await env.DB.prepare("SELECT key, value FROM app_settings WHERE key LIKE 'pg_%'").all<{
          key: string;
          value: string;
        }>();
        const cfg = Object.fromEntries(results.map((r) => [r.key, r.value]));
        return json({
          provider: cfg.pg_provider || "Bank Payment Gateway / UPI",
          mode: cfg.pg_mode || "LIVE",
          upi_vpa: cfg.pg_upi_vpa || "buymecart@okicici",
          bank_name: cfg.pg_bank_name || "",
          account_name: cfg.pg_account_name || "BuyMeCart",
          account_no: cfg.pg_account_no || "",
          ifsc: cfg.pg_ifsc || "",
          gateway_url: cfg.pg_gateway_url || "",
          key_id: cfg.pg_key_id || "",
        });
      }

      // ─── Authenticated Customer Routes ───────────────────────────────
      if (path === "/api/orders" && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        if (!user.is_verified) return err("Please verify your account first", 403);
        const body = await parseJson<{
          items: { product_id: number; quantity: number }[];
          payment_method: "ONLINE" | "COD";
          shipping_address: string;
          contact_phone?: string;
          gift_note?: string;
          captcha_token?: string;
          captcha_answer?: string;
        }>(request);

        if (!(await verifyCaptcha(body.captcha_token, body.captcha_answer, env))) {
          return err("CAPTCHA expired or incorrect. Please enter the new code.", 400);
        }
        const addrClean = (body.shipping_address || "").trim();
        if (addrClean.length < 8) {
          return err("Please enter a complete delivery address (minimum 8 characters).", 400);
        }
        const rawPhone = (body.contact_phone || user.phone || "").replace(/\D/g, "").slice(-10);
        if (!/^\d{10}$/.test(rawPhone)) {
          return err("Please enter a valid 10-digit mobile number for delivery.", 400);
        }
        if (rawPhone !== user.phone) {
          await env.DB.prepare("UPDATE users SET phone = ? WHERE id = ?").bind(rawPhone, user.id).run();
        }

        let total = 0;
        const resolved: Array<{ prod: Record<string, unknown>; qty: number }> = [];
        for (const item of body.items) {
          const prod = await env.DB.prepare("SELECT * FROM products WHERE id = ? AND is_approved = 1 AND is_active = 1")
            .bind(item.product_id)
            .first<Record<string, unknown>>();
          if (!prod) return err(`Product ${item.product_id} unavailable`, 404);
          if (Number(prod.stock_qty) < item.quantity) return err(`Insufficient stock for ${prod.name}`, 400);
          total += Number(prod.selling_price) * item.quantity;
          resolved.push({ prod, qty: item.quantity });
        }

        const payStatus = body.payment_method === "ONLINE" ? "PAID" : "COD_PENDING";
        const orderRes = await env.DB.prepare(
          `INSERT INTO orders (customer_id, total_amount, payment_method, payment_status, order_status, shipping_address, gift_note)
           VALUES (?, ?, ?, ?, 'PLACED', ?, ?)`
        )
          .bind(user.id, Math.round(total * 100) / 100, body.payment_method, payStatus, body.shipping_address.trim(), body.gift_note || null)
          .run();
        const orderId = Number(orderRes.meta.last_row_id);

        const stmts: D1PreparedStatement[] = [];
        const distAlerts = new Map<number, string[]>();
        for (const { prod, qty } of resolved) {
          stmts.push(
            env.DB.prepare("UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?").bind(qty, prod.id),
            env.DB.prepare(
              `INSERT INTO order_items (order_id, product_id, distributor_id, product_name, category_slug, unit_label, quantity, unit_price, base_cost, fulfillment_status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
            ).bind(orderId, prod.id, prod.distributor_id, prod.name, prod.category_slug, prod.unit_label, qty, prod.selling_price, prod.base_cost)
          );
          const dId = Number(prod.distributor_id);
          distAlerts.set(dId, [...(distAlerts.get(dId) || []), `${prod.name} x${qty}`]);
        }
        for (const [dId, itemsSummary] of distAlerts.entries()) {
          stmts.push(
            env.DB.prepare(
              `INSERT INTO alerts (order_id, recipient_role, recipient_id, channel, message, status, is_read)
               VALUES (?, 'distributor', ?, 'PORTAL', ?, 'SENT', 0)`
            ).bind(orderId, dId, `New BuyMeCart Order #${orderId}: ${itemsSummary.join(", ")}`)
          );
        }
        const adminRow = await env.DB.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").first<{ id: number }>();
        if (adminRow) {
          stmts.push(
            env.DB.prepare(
              `INSERT INTO alerts (order_id, recipient_role, recipient_id, channel, message, status, is_read)
               VALUES (?, 'admin', ?, 'PORTAL', ?, 'SENT', 0)`
            ).bind(orderId, adminRow.id, `Order #${orderId} placed (₹${Math.round(total * 100) / 100}, ${body.payment_method})`)
          );
        }
        await env.DB.batch(stmts);
        const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first<Record<string, unknown>>();
        return json({
          order_id: order?.id,
          total_amount: order?.total_amount,
          payment_method: order?.payment_method,
          payment_status: order?.payment_status,
          order_status: order?.order_status,
          created_at: order?.created_at,
        });
      }

      if (path === "/api/orders/my" && method === "GET") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const { results: orders } = await env.DB.prepare("SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC")
          .bind(user.id)
          .all<Record<string, unknown>>();
        const out = [];
        for (const o of orders) {
          const { results: items } = await env.DB.prepare(
            "SELECT product_id, product_name, unit_label, quantity, unit_price FROM order_items WHERE order_id = ?"
          )
            .bind(o.id)
            .all();
          out.push({
            id: o.id,
            total_amount: o.total_amount,
            payment_method: o.payment_method,
            payment_status: o.payment_status,
            order_status: o.order_status,
            shipping_address: o.shipping_address,
            gift_note: o.gift_note,
            created_at: o.created_at,
            cancel_seconds_left: cancelSecondsLeft(String(o.created_at), String(o.order_status)),
            items,
          });
        }
        return json(out);
      }

      const cancelMatch = path.match(/^\/api\/orders\/(\d+)\/cancel$/);
      if (cancelMatch && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const orderId = Number(cancelMatch[1]);
        const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND customer_id = ?")
          .bind(orderId, user.id)
          .first<Record<string, unknown>>();
        if (!order) return err("Order not found", 404);
        if (order.order_status === "DELIVERED" || order.order_status === "CANCELLED") {
          return err(`Cannot cancel order in ${order.order_status} state`, 400);
        }
        if (cancelSecondsLeft(String(order.created_at), String(order.order_status)) <= 0) {
          return err("15-minute cancellation window has expired", 400);
        }
        const { results: items } = await env.DB.prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ?")
          .bind(orderId)
          .all<{ product_id: number; quantity: number }>();
        await env.DB.batch([
          ...items.map((it) => env.DB.prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?").bind(it.quantity, it.product_id)),
          env.DB.prepare("UPDATE orders SET order_status = 'CANCELLED' WHERE id = ?").bind(orderId),
        ]);
        return json({ order_id: orderId, order_status: "CANCELLED" });
      }

      if (path === "/api/ratings/user" && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const body = await parseJson<{ target_user_id: number; order_id?: number; rating: number; comment?: string }>(request);
        const res = await env.DB.prepare(
          "INSERT INTO user_ratings (rater_id, target_user_id, order_id, rating, comment) VALUES (?, ?, ?, ?, ?)"
        )
          .bind(user.id, body.target_user_id, body.order_id || null, body.rating, body.comment || "")
          .run();
        return json({ id: res.meta.last_row_id, ok: true });
      }

      const ratingUserMatch = path.match(/^\/api\/ratings\/user\/(\d+)$/);
      if (ratingUserMatch && method === "GET") {
        const targetId = Number(ratingUserMatch[1]);
        const { results } = await env.DB.prepare(
          "SELECT ur.*, u.name as rater_name FROM user_ratings ur JOIN users u ON ur.rater_id = u.id WHERE ur.target_user_id = ? ORDER BY ur.id DESC"
        )
          .bind(targetId)
          .all();
        const avg = await env.DB.prepare("SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM user_ratings WHERE target_user_id = ?")
          .bind(targetId)
          .first<{ avg_r: number | null; cnt: number }>();
        return json({
          avg_rating: avg && avg.cnt > 0 ? Math.round(Number(avg.avg_r) * 10) / 10 : 5.0,
          count: avg?.cnt || 0,
          reviews: results,
        });
      }

      // ─── Offers (Distributor / Admin) ────────────────────────────────
      if (path === "/api/offers" && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user || (user.role !== "distributor" && user.role !== "admin")) return err("Distributor access required", 403);
        const body = await parseJson<{
          title: string;
          subtitle?: string;
          badge_text?: string;
          discount_percent?: number;
          category_slug?: string;
        }>(request);
        const res = await env.DB.prepare(
          "INSERT INTO offers (title, subtitle, badge_text, discount_percent, category_slug, created_by_id, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)"
        )
          .bind(
            body.title.trim(),
            body.subtitle || "",
            (body.badge_text || "FESTIVE OFFER").trim(),
            body.discount_percent || 15,
            body.category_slug || "all",
            user.id
          )
          .run();
        return json({ id: res.meta.last_row_id, title: body.title.trim(), is_active: true });
      }

      const delOfferMatch = path.match(/^\/api\/offers\/(\d+)$/);
      if (delOfferMatch && method === "DELETE") {
        const user = await getAuthUser(request, env);
        if (!user || (user.role !== "distributor" && user.role !== "admin")) return err("Distributor access required", 403);
        const offerId = Number(delOfferMatch[1]);
        if (user.role === "admin") {
          await env.DB.prepare("DELETE FROM offers WHERE id = ?").bind(offerId).run();
        } else {
          await env.DB.prepare("DELETE FROM offers WHERE id = ? AND created_by_id = ?").bind(offerId, user.id).run();
        }
        return json({ deleted: true });
      }

      // ─── Distributor Portal ──────────────────────────────────────────
      if (path.startsWith("/api/distributor/")) {
        const dist = await getAuthUser(request, env);
        if (!dist) return err("Authentication required", 401);
        if (!dist.is_verified || (dist.role !== "distributor" && dist.role !== "admin")) {
          return err("Distributor access required", 403);
        }

        if (path === "/api/distributor/upload-media" && method === "POST") {
          const form = await request.formData();
          const file = form.get("file");
          if (!(file instanceof File)) return err("No media file provided", 400);
          const contentType = file.type || "application/octet-stream";
          const isImage = contentType.startsWith("image/");
          const isVideo = contentType.startsWith("video/");
          if (!isImage && !isVideo) return err("Only image or video files are allowed", 400);
          const buf = new Uint8Array(await file.arrayBuffer());
          if (buf.byteLength > 2.5 * 1024 * 1024) {
            return err("File too large (max 2.5MB for web upload)", 400);
          }
          let bin = "";
          const chunk = 0x8000;
          for (let i = 0; i < buf.length; i += chunk) {
            bin += String.fromCharCode(...buf.subarray(i, i + chunk));
          }
          const b64 = btoa(bin);
          const assetId = crypto.randomUUID();
          await env.DB.prepare("INSERT INTO media_assets (id, content_type, data_base64) VALUES (?, ?, ?)")
            .bind(assetId, contentType, b64)
            .run();
          const urlPath = isVideo
            ? `/api/media/asset/${assetId}?kind=video`
            : `/api/media/asset/${assetId}`;
          return json({
            raw_image_url: urlPath,
            promo_image_url: urlPath,
            promo_gif_url: "",
            media_kind: isVideo ? "video" : "image",
          });
        }

        if (path === "/api/distributor/products" && method === "GET") {
          const { results: rows } = await env.DB.prepare("SELECT * FROM products WHERE distributor_id = ? ORDER BY id DESC")
            .bind(dist.id)
            .all<Record<string, unknown>>();
          const { results: soldRows } = await env.DB.prepare(
            "SELECT product_id, COALESCE(SUM(quantity), 0) as qty FROM order_items WHERE distributor_id = ? GROUP BY product_id"
          )
            .bind(dist.id)
            .all<{ product_id: number; qty: number }>();
          const soldMap = new Map(soldRows.map((r) => [r.product_id, Number(r.qty)]));
          return json(
            rows.map((p) => ({
              id: p.id,
              name: p.name,
              description: p.description || "",
              category_slug: p.category_slug,
              base_cost: p.base_cost,
              selling_price: p.selling_price,
              unit_label: p.unit_label,
              stock_qty: p.stock_qty,
              units_sold: soldMap.get(Number(p.id)) || 0,
              promo_image_url: p.promo_image_url,
              promo_gif_url: p.promo_gif_url,
              selected_media_type: p.selected_media_type,
              is_approved: Boolean(p.is_approved),
              is_active: Boolean(p.is_active),
            }))
          );
        }

        if (path === "/api/distributor/products" && method === "POST") {
          const body = await parseJson<Record<string, unknown>>(request);
          const baseCost = Number(body.base_cost || 100);
          const sellingPrice = Math.round(baseCost * 1.25 * 100) / 100;
          const fallbackUrl = `/api/media/item.svg?title=${encodeURIComponent(String(body.name || "Item"))}&cat=${encodeURIComponent(String(body.category_slug || "sweets-snacks"))}&price=${encodeURIComponent(`₹${Math.round(sellingPrice)}`)}`;
          const res = await env.DB.prepare(
            `INSERT INTO products (name, description, category_slug, distributor_id, base_cost, selling_price, unit_label, stock_qty, raw_image_url, promo_image_url, promo_gif_url, selected_media_type, is_approved, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`
          )
            .bind(
              String(body.name || "").trim(),
              String(body.description || ""),
              String(body.category_slug || "sweets-snacks"),
              dist.id,
              baseCost,
              sellingPrice,
              String(body.unit_label || "500g"),
              Number(body.stock_qty ?? 30),
              body.raw_image_url || fallbackUrl,
              body.promo_image_url || fallbackUrl,
              body.promo_gif_url || fallbackUrl,
              String(body.selected_media_type || "promo_image")
            )
            .run();
          return json({ id: res.meta.last_row_id, message: "Item submitted for Admin rate-card approval", is_approved: false });
        }

        const distProdMatch = path.match(/^\/api\/distributor\/products\/(\d+)$/);
        if (distProdMatch && method === "PATCH") {
          const prodId = Number(distProdMatch[1]);
          const prod = await env.DB.prepare("SELECT id FROM products WHERE id = ? AND distributor_id = ?").bind(prodId, dist.id).first();
          if (!prod) return err("Product not found", 404);
          const body = await parseJson<Record<string, unknown>>(request);
          const allowed = ["name", "description", "category_slug", "base_cost", "stock_qty", "unit_label", "raw_image_url", "promo_image_url", "promo_gif_url", "is_active"];
          const cols: string[] = [];
          const vals: unknown[] = [];
          for (const k of allowed) {
            if (k in body && body[k] !== undefined) {
              cols.push(`${k} = ?`);
              vals.push(typeof body[k] === "boolean" ? (body[k] ? 1 : 0) : body[k]);
            }
          }
          if (cols.length > 0) {
            await env.DB.prepare(`UPDATE products SET ${cols.join(", ")} WHERE id = ?`).bind(...vals, prodId).run();
          }
          return json({ id: prodId, updated: true });
        }

        if (distProdMatch && method === "DELETE") {
          const prodId = Number(distProdMatch[1]);
          const prod = await env.DB.prepare("SELECT id FROM products WHERE id = ? AND distributor_id = ?").bind(prodId, dist.id).first();
          if (!prod) return err("Product not found", 404);
          await env.DB.batch([
            env.DB.prepare("DELETE FROM reviews WHERE product_id = ?").bind(prodId),
            env.DB.prepare("DELETE FROM products WHERE id = ? AND distributor_id = ?").bind(prodId, dist.id),
          ]);
          return json({ id: prodId, deleted: true });
        }

        if (path === "/api/distributor/orders" && method === "GET") {
          const { results } = await env.DB.prepare(
            `SELECT oi.*, o.shipping_address, o.gift_note, o.payment_method, o.payment_status,
                    u.name AS customer_name, u.phone AS customer_phone, u.email AS customer_email
             FROM order_items oi
             JOIN orders o ON oi.order_id = o.id
             JOIN users u ON o.customer_id = u.id
             WHERE oi.distributor_id = ?
             ORDER BY oi.id DESC`
          )
            .bind(dist.id)
            .all<Record<string, unknown>>();
          return json(
            results.map((it) => ({
              order_item_id: it.id,
              order_id: it.order_id,
              product_name: it.product_name,
              unit_label: it.unit_label,
              quantity: it.quantity,
              base_cost: it.base_cost,
              fulfillment_status: it.fulfillment_status,
              customer_name: it.customer_name,
              customer_phone: it.customer_phone,
              customer_email: it.customer_email,
              shipping_address: it.shipping_address,
              gift_note: it.gift_note,
              payment_method: it.payment_method,
              payment_status: it.payment_status,
            }))
          );
        }

        const dispatchMatch = path.match(/^\/api\/distributor\/orders\/(\d+)\/dispatch$/);
        if (dispatchMatch && method === "PATCH") {
          const itemId = Number(dispatchMatch[1]);
          const row = await env.DB.prepare("SELECT id FROM order_items WHERE id = ? AND distributor_id = ?")
            .bind(itemId, dist.id)
            .first();
          if (!row) return err("Order item not found", 404);
          await env.DB.prepare("UPDATE order_items SET fulfillment_status = 'DISPATCHED' WHERE id = ?").bind(itemId).run();
          return json({ order_item_id: itemId, fulfillment_status: "DISPATCHED" });
        }

        if (path === "/api/distributor/payouts" && method === "GET") {
          const { results: payouts } = await env.DB.prepare("SELECT * FROM payouts WHERE distributor_id = ? ORDER BY id DESC")
            .bind(dist.id)
            .all<Record<string, unknown>>();
          const earnedRow = await env.DB.prepare(
            "SELECT COALESCE(SUM(base_cost * quantity), 0) as total FROM order_items WHERE distributor_id = ?"
          )
            .bind(dist.id)
            .first<{ total: number }>();
          const earned = Number(earnedRow?.total || 0);
          const paid = payouts.filter((p) => p.status === "PAID").reduce((s, p) => s + Number(p.amount || 0), 0);
          return json({
            total_earned: Math.round(earned * 100) / 100,
            total_paid: Math.round(paid * 100) / 100,
            pending_balance: Math.round(Math.max(0, earned - paid) * 100) / 100,
            history: payouts,
          });
        }

        if (path === "/api/distributor/alerts" && method === "GET") {
          const { results } = await env.DB.prepare(
            "SELECT * FROM alerts WHERE recipient_role = 'distributor' AND recipient_id = ? ORDER BY id DESC LIMIT 30"
          )
            .bind(dist.id)
            .all<Record<string, unknown>>();
          const unread = results.filter((r) => !r.is_read && r.channel === "PORTAL").length;
          return json({ unread_count: unread, alerts: results });
        }

        if (path === "/api/distributor/alerts/mark-read" && method === "POST") {
          await env.DB.prepare("UPDATE alerts SET is_read = 1 WHERE recipient_role = 'distributor' AND recipient_id = ?")
            .bind(dist.id)
            .run();
          return json({ ok: true });
        }
      }

      // ─── Admin Panel ─────────────────────────────────────────────────
      if (path.startsWith("/api/admin/")) {
        const admin = await getAuthUser(request, env);
        if (!admin) return err("Authentication required", 401);
        if (!admin.is_verified || admin.role !== "admin") return err("Admin access required", 403);

        if (path === "/api/admin/overview" && method === "GET") {
          const rev = await env.DB.prepare("SELECT COALESCE(SUM(total_amount), 0) as v FROM orders").first<{ v: number }>();
          const ord = await env.DB.prepare("SELECT COUNT(*) as v FROM orders").first<{ v: number }>();
          const cust = await env.DB.prepare("SELECT COUNT(*) as v FROM users WHERE role = 'customer'").first<{ v: number }>();
          const dist = await env.DB.prepare("SELECT COUNT(*) as v FROM users WHERE role = 'distributor'").first<{ v: number }>();
          const { results: cats } = await env.DB.prepare("SELECT slug, name FROM categories").all<{ slug: string; name: string }>();
          const catSales = [];
          for (const c of cats) {
            const r = await env.DB.prepare(
              "SELECT COALESCE(SUM(unit_price * quantity), 0) as rev, COALESCE(SUM(quantity), 0) as qty FROM order_items WHERE category_slug = ?"
            )
              .bind(c.slug)
              .first<{ rev: number; qty: number }>();
            catSales.push({
              category_slug: c.slug,
              category_name: c.name,
              revenue: Math.round(Number(r?.rev || 0) * 100) / 100,
              units_sold: Number(r?.qty || 0),
              has_sales: Number(r?.qty || 0) > 0,
            });
          }
          const { results: zeroSales } = await env.DB.prepare(
            "SELECT id, name, category_slug, selling_price FROM products WHERE id NOT IN (SELECT DISTINCT product_id FROM order_items)"
          ).all();
          return json({
            total_revenue: Math.round(Number(rev?.v || 0) * 100) / 100,
            total_orders: Number(ord?.v || 0),
            total_customers: Number(cust?.v || 0),
            total_distributors: Number(dist?.v || 0),
            category_sales: catSales,
            zero_sales_products: zeroSales,
          });
        }

        if (path === "/api/admin/distributors" && method === "GET") {
          const { results: dists } = await env.DB.prepare("SELECT * FROM users WHERE role = 'distributor' ORDER BY id DESC").all<DbUser>();
          const out = [];
          for (const d of dists) {
            const e = await env.DB.prepare("SELECT COALESCE(SUM(base_cost * quantity), 0) as v FROM order_items WHERE distributor_id = ?")
              .bind(d.id)
              .first<{ v: number }>();
            const p = await env.DB.prepare("SELECT COALESCE(SUM(amount), 0) as v FROM payouts WHERE distributor_id = ? AND status = 'PAID'")
              .bind(d.id)
              .first<{ v: number }>();
            const earned = Number(e?.v || 0);
            const paid = Number(p?.v || 0);
            out.push({
              id: d.id,
              name: d.name,
              email: d.email,
              phone: d.phone,
              internal_partner_name: d.internal_partner_name,
              is_verified: Boolean(d.is_verified),
              is_active: Boolean(d.is_active),
              total_earned: Math.round(earned * 100) / 100,
              total_paid: Math.round(paid * 100) / 100,
              pending_balance: Math.round(Math.max(0, earned - paid) * 100) / 100,
            });
          }
          return json(out);
        }

        if (path === "/api/admin/customers" && method === "GET") {
          const { results: custs } = await env.DB.prepare("SELECT * FROM users WHERE role = 'customer' ORDER BY id DESC").all<DbUser>();
          const out = [];
          for (const c of custs) {
            const stats = await env.DB.prepare(
              "SELECT COUNT(*) as cnt, COALESCE(SUM(total_amount), 0) as spent FROM orders WHERE customer_id = ?"
            )
              .bind(c.id)
              .first<{ cnt: number; spent: number }>();
            out.push({
              id: c.id,
              name: c.name,
              email: c.email,
              phone: c.phone,
              is_verified: Boolean(c.is_verified),
              is_active: Boolean(c.is_active),
              created_at: c.created_at,
              order_count: Number(stats?.cnt || 0),
              total_spent: Math.round(Number(stats?.spent || 0) * 100) / 100,
            });
          }
          return json(out);
        }

        const userStatusMatch = path.match(/^\/api\/admin\/users\/(\d+)\/status$/);
        if (userStatusMatch && method === "PATCH") {
          const userId = Number(userStatusMatch[1]);
          const body = await parseJson<{ is_active: boolean }>(request);
          await env.DB.prepare("UPDATE users SET is_active = ? WHERE id = ?").bind(body.is_active ? 1 : 0, userId).run();
          return json({ id: userId, is_active: Boolean(body.is_active) });
        }

        if (path === "/api/admin/distributors" && method === "POST") {
          const body = await parseJson<{
            name: string;
            email: string;
            phone?: string;
            password: string;
            internal_partner_name: string;
          }>(request);
          const email = body.email.trim().toLowerCase();
          if (await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first()) {
            return err("Email already exists", 400);
          }
          const pwdHash = await hashPassword(body.password);
          const res = await env.DB.prepare(
            `INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active, internal_partner_name)
             VALUES (?, ?, ?, ?, 'distributor', 1, 1, ?)`
          )
            .bind(body.name.trim(), email, body.phone || null, pwdHash, body.internal_partner_name.trim())
            .run();
          return json({ id: res.meta.last_row_id, message: "Distributor created & activated" });
        }

        if (path === "/api/admin/products" && method === "GET") {
          const { results: items } = await env.DB.prepare("SELECT * FROM products ORDER BY id DESC").all<Record<string, unknown>>();
          const { results: dists } = await env.DB.prepare("SELECT id, name, internal_partner_name FROM users WHERE role = 'distributor'").all<DbUser>();
          const lookup = new Map(dists.map((d) => [d.id, d.internal_partner_name || d.name]));
          return json(
            items.map((p) => ({
              id: p.id,
              name: p.name,
              description: p.description || "",
              category_slug: p.category_slug,
              internal_partner: lookup.get(Number(p.distributor_id)) || "Partner",
              base_cost: p.base_cost,
              selling_price: p.selling_price,
              unit_label: p.unit_label,
              stock_qty: p.stock_qty,
              promo_image_url: p.promo_image_url,
              promo_gif_url: p.promo_gif_url,
              is_approved: Boolean(p.is_approved),
              is_active: Boolean(p.is_active),
            }))
          );
        }

        if (path === "/api/admin/products" && method === "POST") {
          const body = await parseJson<Record<string, unknown>>(request);
          const name = String(body.name || "").trim();
          const cat = String(body.category_slug || "sweets-snacks");
          const price = Number(body.selling_price || 199);
          const mediaUrl = `/api/media/admin.svg?title=${encodeURIComponent(name)}&cat=${encodeURIComponent(cat)}&price=${encodeURIComponent(`₹${Math.round(price)}`)}`;
          const res = await env.DB.prepare(
            `INSERT INTO products (name, description, category_slug, distributor_id, base_cost, selling_price, unit_label, stock_qty, raw_image_url, promo_image_url, promo_gif_url, selected_media_type, is_approved, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'promo_image', 1, 1)`
          )
            .bind(name, String(body.description || ""), cat, Number(body.distributor_id), Number(body.base_cost), price, String(body.unit_label || "500g"), Number(body.stock_qty ?? 30), mediaUrl, mediaUrl, mediaUrl)
            .run();
          return json({ id: res.meta.last_row_id, message: "Product created & published to BuyMeCart" });
        }

        const adminProdMatch = path.match(/^\/api\/admin\/products\/(\d+)$/);
        if (adminProdMatch && method === "PATCH") {
          const prodId = Number(adminProdMatch[1]);
          const prod = await env.DB.prepare("SELECT id FROM products WHERE id = ?").bind(prodId).first();
          if (!prod) return err("Product not found", 404);
          const body = await parseJson<Record<string, unknown>>(request);
          const allowed = ["name", "description", "category_slug", "base_cost", "selling_price", "stock_qty", "is_approved", "is_active", "unit_label"];
          const cols: string[] = [];
          const vals: unknown[] = [];
          for (const k of allowed) {
            if (k in body && body[k] !== undefined) {
              cols.push(`${k} = ?`);
              vals.push(typeof body[k] === "boolean" ? (body[k] ? 1 : 0) : body[k]);
            }
          }
          if (cols.length > 0) {
            await env.DB.prepare(`UPDATE products SET ${cols.join(", ")} WHERE id = ?`).bind(...vals, prodId).run();
          }
          const updated = await env.DB.prepare("SELECT id, selling_price, is_approved FROM products WHERE id = ?")
            .bind(prodId)
            .first<{ id: number; selling_price: number; is_approved: number }>();
          return json({ id: updated?.id, selling_price: updated?.selling_price, is_approved: Boolean(updated?.is_approved) });
        }

        if (adminProdMatch && method === "DELETE") {
          const prodId = Number(adminProdMatch[1]);
          const prod = await env.DB.prepare("SELECT id FROM products WHERE id = ?").bind(prodId).first();
          if (!prod) return err("Product not found", 404);
          await env.DB.batch([
            env.DB.prepare("DELETE FROM reviews WHERE product_id = ?").bind(prodId),
            env.DB.prepare("DELETE FROM products WHERE id = ?").bind(prodId),
          ]);
          return json({ id: prodId, deleted: true });
        }

        if (path === "/api/admin/orders" && method === "GET") {
          const { results: orders } = await env.DB.prepare(
            "SELECT o.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email FROM orders o JOIN users u ON o.customer_id = u.id ORDER BY o.id DESC"
          ).all<Record<string, unknown>>();
          const res = [];
          for (const o of orders) {
            const { results: items } = await env.DB.prepare(
              "SELECT product_name, unit_label, quantity, unit_price, fulfillment_status FROM order_items WHERE order_id = ?"
            )
              .bind(o.id)
              .all();
            res.push({
              id: o.id,
              customer_name: o.customer_name,
              customer_phone: o.customer_phone,
              customer_email: o.customer_email,
              shipping_address: o.shipping_address,
              gift_note: o.gift_note,
              total_amount: o.total_amount,
              payment_method: o.payment_method,
              payment_status: o.payment_status,
              order_status: o.order_status,
              created_at: o.created_at,
              items,
            });
          }
          return json(res);
        }

        const adminOrdStatusMatch = path.match(/^\/api\/admin\/orders\/(\d+)\/status$/);
        if (adminOrdStatusMatch && method === "PATCH") {
          const orderId = Number(adminOrdStatusMatch[1]);
          const body = await parseJson<{ order_status: string }>(request);
          const order = await env.DB.prepare("SELECT id FROM orders WHERE id = ?").bind(orderId).first();
          if (!order) return err("Order not found", 404);
          await env.DB.prepare("UPDATE orders SET order_status = ? WHERE id = ?").bind(body.order_status, orderId).run();
          if (body.order_status === "DELIVERED") {
            await env.DB.prepare("UPDATE orders SET payment_status = 'PAID' WHERE id = ?").bind(orderId).run();
          }
          return json({ order_id: orderId, order_status: body.order_status });
        }

        if (path === "/api/admin/payouts" && method === "POST") {
          const body = await parseJson<{ distributor_id: number; amount: number; reference_note?: string }>(request);
          const dist = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'distributor'").bind(body.distributor_id).first();
          if (!dist) return err("Distributor not found", 404);
          const res = await env.DB.prepare("INSERT INTO payouts (distributor_id, amount, status, reference_note) VALUES (?, ?, 'PAID', ?)")
            .bind(body.distributor_id, body.amount, body.reference_note || "BuyMeCart Payout")
            .run();
          return json({ id: res.meta.last_row_id, amount: body.amount, status: "PAID" });
        }

        if (path === "/api/admin/alerts" && method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM alerts WHERE recipient_role = 'admin' ORDER BY id DESC LIMIT 40").all<
            Record<string, unknown>
          >();
          const unread = results.filter((r) => !r.is_read && r.channel === "PORTAL").length;
          return json({ unread_count: unread, alerts: results });
        }

        if (path === "/api/admin/alerts/mark-read" && method === "POST") {
          await env.DB.prepare("UPDATE alerts SET is_read = 1 WHERE recipient_role = 'admin'").run();
          return json({ ok: true });
        }

        if (path === "/api/admin/settings" && method === "GET") {
          const { results } = await env.DB.prepare("SELECT key, value FROM app_settings").all<{ key: string; value: string }>();
          return json(Object.fromEntries(results.map((r) => [r.key, r.value])));
        }

        if (path === "/api/admin/settings" && method === "POST") {
          const body = await parseJson<{ settings: Record<string, string> }>(request);
          const entries = Object.entries(body.settings || {});
          if (entries.length > 0) {
            await env.DB.batch(
              entries.map(([k, v]) => env.DB.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)").bind(k, String(v)))
            );
          }
          return json({ saved: entries.length });
        }

        if (path === "/api/admin/rate-card/export" && method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY id ASC").all<Record<string, unknown>>();
          const lines = [
            "Product ID,Product Name,Category,Unit,Base Cost,Selling Price,Stock,Approved",
            ...results.map((p) =>
              [p.id, `"${String(p.name).replace(/"/g, '""')}"`, p.category_slug, p.unit_label, p.base_cost, p.selling_price, p.stock_qty, Boolean(p.is_approved)].join(",")
            ),
          ];
          return new Response(lines.join("\n"), {
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": "attachment; filename=buymecart_rate_card.csv",
              ...CORS_HEADERS,
            },
          });
        }

        if (path === "/api/admin/monthly-export" && method === "GET") {
          const targetMonth = url.searchParams.get("month") || new Date().toISOString().slice(0, 7);
          const { results: orders } = await env.DB.prepare("SELECT * FROM orders WHERE substr(created_at, 1, 7) = ? ORDER BY id DESC")
            .bind(targetMonth)
            .all<Record<string, unknown>>();
          const lines = [
            "Order ID,Date,Payment Method,Payment Status,Order Status,Total (INR)",
            ...orders.map((o) => [o.id, o.created_at, o.payment_method, o.payment_status, o.order_status, o.total_amount].join(",")),
          ];
          return new Response(lines.join("\n"), {
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": `attachment; filename=buymecart_ca_audit_${targetMonth}.csv`,
              ...CORS_HEADERS,
            },
          });
        }
      }

      if (path === "/api/support/chat" && method === "POST") {
        const body = await parseJson<{ session_id?: string; message?: string }>(request);
        const msg = (body.message || "").trim();
        if (!msg) return err("Message is required", 400);
        const sessionId = (body.session_id || crypto.randomUUID()).slice(0, 64);
        const user = await getAuthUser(request, env);
        const result = await runSupportAi(env, { sessionId, userMessage: msg, user });
        return json({ ...result, session_id: sessionId });
      }

      if (path === "/api/support/feedback" && method === "POST") {
        const body = await parseJson<{ id: number; helpful: number }>(request);
        const helpful = body.helpful > 0 ? 1 : -1;
        await env.DB.prepare("UPDATE support_conversations SET helpful = ? WHERE id = ?").bind(helpful, body.id).run();
        if (helpful < 0) {
          const conv = await env.DB.prepare("SELECT user_message, bot_reply FROM support_conversations WHERE id = ?")
            .bind(body.id)
            .first<{ user_message: string; bot_reply: string }>();
          if (conv) {
            await env.DB.prepare(
              "INSERT INTO support_knowledge (topic, content, source, confidence) VALUES (?, ?, 'feedback-review', 0.5)"
            )
              .bind("Needs Better Answer", `User asked: "${conv.user_message.slice(0, 120)}"`)
              .run();
          }
        }
        return json({ ok: true });
      }

      if (path === "/api/support/knowledge" && method === "GET") {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") return err("Admin access required", 403);
        const { results } = await env.DB.prepare(
          "SELECT * FROM support_knowledge ORDER BY id DESC LIMIT 50"
        ).all<Record<string, unknown>>();
        return json({ items: results });
      }

      if (path === "/api/support/knowledge" && method === "POST") {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") return err("Admin access required", 403);
        const body = await parseJson<{ topic: string; content: string }>(request);
        if (!body.topic?.trim() || !body.content?.trim()) return err("Topic and content are required", 400);
        const res = await env.DB.prepare(
          "INSERT INTO support_knowledge (topic, content, source, confidence) VALUES (?, ?, 'admin', 1.0)"
        )
          .bind(body.topic.trim(), body.content.trim())
          .run();
        return json({ id: res.meta.last_row_id, ok: true });
      }

      if (path.startsWith("/api/support/knowledge/") && method === "DELETE") {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") return err("Admin access required", 403);
        const id = Number(path.split("/").pop());
        if (!id) return err("Invalid knowledge ID", 400);
        await env.DB.prepare("DELETE FROM support_knowledge WHERE id = ?").bind(id).run();
        return json({ deleted: true });
      }

      return err("Not found", 404);
    } catch (e) {
      return err(e instanceof Error ? e.message : "Internal server error", 500);
    }
  },
};
