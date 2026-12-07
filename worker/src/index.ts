import { createTotpSecret, hashPassword, signJwt, verifyJwt, verifyPassword, verifyTotp } from "./crypto";
import { ensureSeeded, renderProductSvg } from "./db";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BUYMECART_JWT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  MICROSOFT_CLIENT_ID?: string;
  RESEND_API_KEY?: string;
  APP_BASE_URL?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  RAZORPAY_KEY_SECRET?: string;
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
  two_factor_secret: string | null;
  two_factor_enabled: number;
  two_factor_attempts: number;
  two_factor_locked_until: number | null;
  password_reset_token_hash: string | null;
  password_reset_expires_at: number | null;
  deleted_at: string | null;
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

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqualHex(left: string, right: string): boolean {
  if (!/^[0-9a-f]+$/i.test(left) || !/^[0-9a-f]+$/i.test(right) || left.length !== right.length) return false;
  let diff = 0;
  left = left.toLowerCase();
  right = right.toLowerCase();
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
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
  if (!env.BUYMECART_JWT_SECRET || env.BUYMECART_JWT_SECRET.length < 32) {
    throw new Error("BUYMECART_JWT_SECRET must be configured with at least 32 characters");
  }
  return env.BUYMECART_JWT_SECRET;
}

async function getAuthUser(request: Request, env: Env): Promise<DbUser | null> {
  const auth = request.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const payload = await verifyJwt(auth.slice(7).trim(), jwtSecret(env));
  if (!payload || !payload.sub) return null;
  if (payload.purpose && payload.purpose !== "access") return null;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(Number(payload.sub)).first<DbUser>();
  if (!user || !user.is_active) return null;
  if (
    (user.role === "admin" || user.role === "distributor") &&
    (!user.two_factor_enabled || payload.purpose !== "access" || payload.mfa !== true)
  ) {
    return null;
  }
  return user;
}

async function getTwoFactorUser(
  request: Request,
  env: Env
): Promise<{ user: DbUser; purpose: string; locked: boolean } | null> {
  const auth = request.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const payload = await verifyJwt(auth.slice(7).trim(), jwtSecret(env));
  const purpose = payload?.purpose;
  if (!payload?.sub || (purpose !== "two_factor_setup" && purpose !== "two_factor_challenge")) return null;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(Number(payload.sub)).first<DbUser>();
  if (!user || !user.is_active || (user.role !== "admin" && user.role !== "distributor")) return null;
  if (purpose === "two_factor_setup" && user.two_factor_enabled) return null;
  if (purpose === "two_factor_challenge" && !user.two_factor_enabled) return null;
  return {
    user,
    purpose,
    locked: Boolean(user.two_factor_locked_until && user.two_factor_locked_until > Math.floor(Date.now() / 1000)),
  };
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

async function sendPasswordResetEmail(env: Env, email: string, resetUrl: string): Promise<boolean> {
  const { results } = await env.DB.prepare(
    "SELECT key, value FROM app_settings WHERE key IN ('pg_resend_api_key', 'pg_from_email', 'smtp_pass', 'smtp_user')"
  ).all<{ key: string; value: string }>();
  const cfg = Object.fromEntries(results.map((r) => [r.key, r.value]));
  const resendKey = (cfg.pg_resend_api_key || env.RESEND_API_KEY || (cfg.smtp_pass?.startsWith("re_") ? cfg.smtp_pass : "") || "").trim();
  const fromEmail = (cfg.pg_from_email || cfg.smtp_user || "BuyMeCart <onboarding@resend.dev>").trim();
  if (!resendKey || !email) {
    console.error("Password reset email not sent: Resend is not configured.");
    return false;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: "Reset your BuyMeCart password",
        html: `<div style="font-family:sans-serif;padding:16px"><h2>Reset your password</h2><p>Use this link within 1 hour to reset your BuyMeCart password:</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p></div>`,
      }),
    });
    if (!response.ok) {
      console.error(`Password reset email delivery failed with status ${response.status}.`);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Password reset email delivery failed.", error);
    return false;
  }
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
        "I'm BuyMeCart AI Mind! I can help with Sweets & Snacks, Homemade Pickles, Gifts, Toys, 1-day Gorakhpur & Lucknow delivery, account access, and order tracking. What are you looking for today?";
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
      if (path === "/api/auth/register" && method === "POST") {
        const body = await parseJson<{
          name: string;
          email: string;
          phone?: string;
          password: string;
          role?: string;
          internal_partner_name?: string;
        }>(request);

        const email = body.email.trim().toLowerCase();
        const existing = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<DbUser>();
        if (existing && existing.is_verified) {
          return err("Email already registered. Please login.", 400);
        }

        const role = body.role === "distributor" ? "distributor" : "customer";
        const pwdHash = await hashPassword(body.password);
        let user: DbUser | null = null;
        if (existing && !existing.is_verified) {
          await env.DB.prepare(
            `UPDATE users SET name = ?, phone = ?, password_hash = ?, role = ?, is_verified = 1,
             verification_code = NULL, internal_partner_name = ?
             WHERE id = ?`
          )
            .bind(
              body.name.trim(),
              body.phone || null,
              pwdHash,
              role,
              role === "distributor" ? body.internal_partner_name || null : null,
              existing.id
            )
            .run();
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(existing.id).first<DbUser>();
        } else {
          const res = await env.DB.prepare(
            `INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active, verification_code, internal_partner_name)
             VALUES (?, ?, ?, ?, ?, 1, 1, NULL, ?)`
          )
            .bind(
              body.name.trim(),
              email,
              body.phone || null,
              pwdHash,
              role,
              role === "distributor" ? body.internal_partner_name || null : null
            )
            .run();
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(res.meta.last_row_id).first<DbUser>();
        }
        if (!user) return err("Unable to create account.", 500);
        const response: Record<string, unknown> = {
          message: "Account created. You can sign in now.",
          user: userDto(user),
        };
        if (role === "customer") {
          response.access_token = await signJwt(
            { sub: String(user.id), role: user.role, purpose: "access" },
            jwtSecret(env)
          );
        }
        return json(response);
      }

      if (path === "/api/auth/forgot-password" && method === "POST") {
        const body = await parseJson<{
          email: string;
        }>(request);
        const email = (body.email || "").trim().toLowerCase();
        const user = await env.DB.prepare("SELECT id, email FROM users WHERE email = ?")
          .bind(email)
          .first<{ id: number; email: string }>();
        if (user) {
          const bytes = crypto.getRandomValues(new Uint8Array(32));
          const resetToken = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
          const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(resetToken)));
          const tokenHash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
          const expiresAt = Math.floor(Date.now() / 1000) + 3600;
          await env.DB.prepare(
            "UPDATE users SET password_reset_token_hash = ?, password_reset_expires_at = ? WHERE id = ?"
          )
            .bind(tokenHash, expiresAt, user.id)
            .run();
          const appBaseUrl = (env.APP_BASE_URL || new URL(request.url).origin).replace(/\/+$/, "");
          const resetUrl = `${appBaseUrl}/auth?reset_token=${resetToken}`;
          if (!(await sendPasswordResetEmail(env, user.email, resetUrl))) {
            await env.DB.prepare(
              "UPDATE users SET password_reset_token_hash = NULL, password_reset_expires_at = NULL WHERE id = ?"
            )
              .bind(user.id)
              .run();
          }
        }
        return json({
          message: "If an account matches, a password reset link will be sent to its email address.",
        });
      }

      if (path === "/api/auth/reset-password" && method === "POST") {
        const body = await parseJson<{ token: string; new_password: string }>(request);
        if (!body.new_password || body.new_password.length < 6) {
          return err("New password must be at least 6 characters", 400);
        }
        if (!/^[a-f0-9]{64}$/i.test(body.token || "")) return err("Invalid or expired reset link.", 400);
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.token)));
        const tokenHash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
        const newHash = await hashPassword(body.new_password);
        const update = await env.DB.prepare(
          `UPDATE users
           SET password_hash = ?, password_reset_token_hash = NULL, password_reset_expires_at = NULL,
               verification_code = NULL, is_verified = 1
           WHERE password_reset_token_hash = ? AND password_reset_expires_at > ?`
        )
          .bind(newHash, tokenHash, Math.floor(Date.now() / 1000))
          .run();
        if (!update.meta.changes) return err("Invalid or expired reset link.", 400);
        return json({ message: "Password reset successful. You can now sign in." });
      }

      if (path === "/api/auth/login" && method === "POST") {
        const body = await parseJson<{
          email: string;
          password: string;
        }>(request);
        const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(body.email.trim().toLowerCase()).first<DbUser>();
        if (!user || !(await verifyPassword(body.password, user.password_hash))) {
          return err("Invalid email or password", 401);
        }
        if (!user.is_active) return err("Account is disabled", 403);
        if (!user.is_verified) {
          await env.DB.prepare("UPDATE users SET is_verified = 1, verification_code = NULL WHERE id = ?")
            .bind(user.id)
            .run();
          user.is_verified = 1;
        }
        if (user.role === "admin" || user.role === "distributor") {
          if (user.two_factor_locked_until && user.two_factor_locked_until > Math.floor(Date.now() / 1000)) {
            return err("Too many invalid authenticator codes. Try again in 10 minutes.", 429);
          }
          if (!user.two_factor_enabled) {
            const secret = createTotpSecret();
            await env.DB.prepare("UPDATE users SET two_factor_secret = ? WHERE id = ?").bind(secret, user.id).run();
            const setupToken = await signJwt(
              { sub: String(user.id), role: user.role, purpose: "two_factor_setup" },
              jwtSecret(env),
              24,
              600
            );
            const label = encodeURIComponent(`BuyMeCart:${user.email}`);
            return json({
              two_factor_setup_required: true,
              role: user.role,
              setup_token: setupToken,
              secret,
              otpauth_url: `otpauth://totp/${label}?secret=${secret}&issuer=BuyMeCart&algorithm=SHA1&digits=6&period=30`,
            });
          }
          const challengeToken = await signJwt(
            { sub: String(user.id), role: user.role, purpose: "two_factor_challenge" },
            jwtSecret(env),
            24,
            300
          );
          return json({ two_factor_required: true, role: user.role, challenge_token: challengeToken });
        }
        const token = await signJwt(
          { sub: String(user.id), role: user.role, purpose: "access" },
          jwtSecret(env)
        );
        return json({ access_token: token, user: userDto(user) });
      }

      if (path === "/api/auth/2fa/verify" && method === "POST") {
        const challenge = await getTwoFactorUser(request, env);
        if (!challenge) return err("Invalid or expired two-factor request. Please sign in again.", 401);
        if (challenge.locked) return err("Too many invalid authenticator codes. Try again in 10 minutes.", 429);
        const body = await parseJson<{ code: string }>(request);
        if (!challenge.user.two_factor_secret || !(await verifyTotp(challenge.user.two_factor_secret, body.code || ""))) {
          await env.DB.prepare("UPDATE users SET two_factor_attempts = two_factor_attempts + 1 WHERE id = ?")
            .bind(challenge.user.id)
            .run();
          const attempts = await env.DB.prepare("SELECT two_factor_attempts FROM users WHERE id = ?")
            .bind(challenge.user.id)
            .first<{ two_factor_attempts: number }>();
          if ((attempts?.two_factor_attempts ?? 0) >= 5) {
            const lockedUntil = Math.floor(Date.now() / 1000) + 600;
            await env.DB.prepare(
              "UPDATE users SET two_factor_attempts = 0, two_factor_locked_until = ? WHERE id = ?"
            )
              .bind(lockedUntil, challenge.user.id)
              .run();
            return err("Too many invalid authenticator codes. Try again in 10 minutes.", 429);
          }
          return err("Invalid authenticator code", 401);
        }
        if (challenge.purpose === "two_factor_setup") {
          await env.DB.prepare(
            "UPDATE users SET two_factor_enabled = 1, two_factor_attempts = 0, two_factor_locked_until = NULL WHERE id = ?"
          )
            .bind(challenge.user.id)
            .run();
        } else {
          await env.DB.prepare(
            "UPDATE users SET two_factor_attempts = 0, two_factor_locked_until = NULL WHERE id = ?"
          )
            .bind(challenge.user.id)
            .run();
        }
        const token = await signJwt(
          { sub: String(challenge.user.id), role: challenge.user.role, purpose: "access", mfa: true },
          jwtSecret(env)
        );
        return json({ access_token: token, user: userDto(challenge.user) });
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
        if (user.role === "admin" || user.role === "distributor") {
          return err("Admin and distributor accounts must sign in with their password and authenticator code.", 403);
        }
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
        if (user.role === "admin" || user.role === "distributor") {
          return err("Admin and distributor accounts must sign in with their password and authenticator code.", 403);
        }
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
        if (!pin.startsWith("273")) return json({ serviceable: false, pincode: pin, message: "BuyMeCart currently serves Gorakhpur only" });
        const [feeRow, taxRow] = await Promise.all([
          env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_delivery_fee'").first<{ value: string }>(),
          env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_tax_rate'").first<{ value: string }>(),
        ]);
        const deliveryFee = Math.max(0, Number(feeRow?.value || 55));
        const taxRate = Math.max(0, Math.min(100, Number(taxRow?.value || 0)));
        return json({
          serviceable: true,
          pincode: pin,
          delivery_eta: "Gorakhpur local delivery",
          delivery_fee: deliveryFee,
          tax_rate: taxRate,
          quote_source: "Admin-configured estimate; Porter live quote not connected",
          cod_available: false,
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
          razorpay_enabled: Boolean(cfg.pg_key_id && env.RAZORPAY_KEY_SECRET),
        });
      }

      if (path === "/api/payments/razorpay/order" && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const body = await parseJson<{ order_id: number }>(request);
        const order = await env.DB.prepare(
          "SELECT id, total_amount, payment_status, order_status, gateway_order_id FROM orders WHERE id = ? AND customer_id = ?"
        ).bind(body.order_id, user.id).first<{ id: number; total_amount: number; payment_status: string; order_status: string; gateway_order_id: string | null }>();
        if (!order) return err("Order not found", 404);
        if (order.payment_status !== "PAYMENT_PENDING" || order.order_status === "CANCELLED") return err("Order is not awaiting payment", 400);
        const config = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_key_id'").first<{ value: string }>();
        if (!config?.value || !env.RAZORPAY_KEY_SECRET) return err("Razorpay server credentials are not configured", 503);
        if (order.gateway_order_id) return json({ key_id: config.value, gateway_order_id: order.gateway_order_id, amount: Math.round(order.total_amount * 100), currency: "INR" });
        const response = await fetch("https://api.razorpay.com/v1/orders", {
          method: "POST",
          headers: { Authorization: `Basic ${btoa(`${config.value}:${env.RAZORPAY_KEY_SECRET}`)}`, "Content-Type": "application/json" },
          body: JSON.stringify({ amount: Math.round(order.total_amount * 100), currency: "INR", receipt: `BMC-${order.id}`, notes: { local_order_id: String(order.id) } }),
        });
        const result = (await response.json()) as { id?: string; amount?: number; currency?: string; error?: { description?: string } };
        if (!response.ok || !result.id || result.amount !== Math.round(order.total_amount * 100) || result.currency !== "INR") {
          return err(result.error?.description || "Unable to create payment gateway order", 502);
        }
        await env.DB.prepare("UPDATE orders SET gateway_order_id = ? WHERE id = ? AND customer_id = ? AND payment_status = 'PAYMENT_PENDING'")
          .bind(result.id, order.id, user.id).run();
        return json({ key_id: config.value, gateway_order_id: result.id, amount: result.amount, currency: result.currency });
      }

      if (path === "/api/payments/razorpay/verify" && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        const body = await parseJson<{ razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }>(request);
        if (!env.RAZORPAY_KEY_SECRET || !body.razorpay_order_id || !body.razorpay_payment_id || !body.razorpay_signature) return err("Payment verification data is incomplete", 400);
        const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, `${body.razorpay_order_id}|${body.razorpay_payment_id}`);
        if (!safeEqualHex(expected, body.razorpay_signature)) return err("Payment signature verification failed", 400);
        const order = await env.DB.prepare(
          "SELECT id, total_amount, payment_status, order_status FROM orders WHERE gateway_order_id = ? AND customer_id = ?"
        ).bind(body.razorpay_order_id, user.id).first<{ id: number; total_amount: number; payment_status: string; order_status: string }>();
        if (!order) return err("Payment order not found", 404);
        if (order.payment_status === "PAID") return json({ order_id: order.id, payment_status: "PAID", payment_reference: body.razorpay_payment_id });
        if (order.payment_status !== "PAYMENT_PENDING" || order.order_status === "CANCELLED") return err("Order is not awaiting payment", 400);
        const key = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_key_id'").first<{ value: string }>();
        if (!key?.value) return err("Razorpay key is not configured", 503);
        const paymentResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(body.razorpay_payment_id)}`, {
          headers: { Authorization: `Basic ${btoa(`${key.value}:${env.RAZORPAY_KEY_SECRET}`)}` },
        });
        const payment = (await paymentResponse.json()) as { id?: string; order_id?: string; amount?: number; currency?: string; status?: string };
        if (!paymentResponse.ok || payment.order_id !== body.razorpay_order_id || payment.amount !== Math.round(order.total_amount * 100) || payment.currency !== "INR" || payment.status !== "captured") {
          return err("Gateway has not confirmed the full captured payment", 400);
        }
        const eventId = `checkout:${body.razorpay_payment_id}`;
        const existing = await env.DB.prepare("SELECT id FROM payment_events WHERE provider_event_id = ?").bind(eventId).first();
        if (!existing) {
          await env.DB.batch([
            env.DB.prepare("UPDATE orders SET payment_status = 'PAID', payment_reference = ? WHERE id = ? AND payment_status = 'PAYMENT_PENDING'").bind(body.razorpay_payment_id, order.id),
            env.DB.prepare("INSERT INTO payment_events (provider, provider_event_id, payment_reference, order_id, event_type, payload) VALUES ('RAZORPAY', ?, ?, ?, 'checkout.verified', ?)").bind(eventId, body.razorpay_payment_id, order.id, JSON.stringify(payment)),
            env.DB.prepare("INSERT INTO financial_ledger (entry_id, transaction_group_id, order_id, transaction_type, account_code, side, amount, payment_reference) VALUES (?, ?, ?, 'CUSTOMER_COLLECTION', 'GATEWAY_CLEARING', 'DEBIT', ?, ?), (?, ?, ?, 'CUSTOMER_COLLECTION', 'MARKETPLACE_FUNDS', 'CREDIT', ?, ?)")
              .bind(`${eventId}:debit`, eventId, order.id, order.total_amount, body.razorpay_payment_id, `${eventId}:credit`, eventId, order.id, order.total_amount, body.razorpay_payment_id),
          ]);
        }
        return json({ order_id: order.id, payment_status: "PAID", payment_reference: body.razorpay_payment_id });
      }

      if (path === "/api/payments/razorpay/webhook" && method === "POST") {
        if (!env.RAZORPAY_WEBHOOK_SECRET) return err("Razorpay webhook secret is not configured", 503);
        const signature = request.headers.get("x-razorpay-signature") || "";
        const raw = await request.text();
        if (!safeEqualHex(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw), signature)) return err("Invalid webhook signature", 401);
        const event = JSON.parse(raw) as {
          event?: string;
          id?: string;
          payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string; status?: string } } };
        };
        if (!event.id) return err("Webhook event ID is required", 400);
        const providerEventId = `webhook:${event.id}`;
        const prior = await env.DB.prepare("SELECT id FROM payment_events WHERE provider_event_id = ?").bind(providerEventId).first();
        if (prior) return json({ received: true, duplicate: true });
        const payment = event.payload?.payment?.entity;
        if (event.event !== "payment.captured" || !payment?.order_id || !payment.id || payment.status !== "captured") {
          await env.DB.prepare("INSERT INTO payment_events (provider, provider_event_id, payment_reference, event_type, payload) VALUES ('RAZORPAY', ?, ?, ?, ?)")
            .bind(providerEventId, payment?.id || null, event.event || "unknown", raw).run();
          return json({ received: true });
        }
        const order = await env.DB.prepare("SELECT id, total_amount, payment_status, order_status FROM orders WHERE gateway_order_id = ?")
          .bind(payment.order_id).first<{ id: number; total_amount: number; payment_status: string; order_status: string }>();
        if (!order) return err("Local order for payment was not found", 404);
        if (payment.amount !== Math.round(order.total_amount * 100) || payment.currency !== "INR") return err("Captured amount does not match order", 400);
        await env.DB.batch([
          env.DB.prepare("INSERT INTO payment_events (provider, provider_event_id, payment_reference, order_id, event_type, payload) VALUES ('RAZORPAY', ?, ?, ?, ?, ?)")
            .bind(providerEventId, payment.id, order.id, event.event, raw),
          ...(order.payment_status === "PAYMENT_PENDING" && order.order_status !== "CANCELLED" ? [
            env.DB.prepare("UPDATE orders SET payment_status = 'PAID', payment_reference = ? WHERE id = ? AND payment_status = 'PAYMENT_PENDING'").bind(payment.id, order.id),
            env.DB.prepare("INSERT INTO financial_ledger (entry_id, transaction_group_id, order_id, transaction_type, account_code, side, amount, payment_reference) VALUES (?, ?, ?, 'CUSTOMER_COLLECTION', 'GATEWAY_CLEARING', 'DEBIT', ?, ?), (?, ?, ?, 'CUSTOMER_COLLECTION', 'MARKETPLACE_FUNDS', 'CREDIT', ?, ?)")
              .bind(`${providerEventId}:debit`, providerEventId, order.id, order.total_amount, payment.id, `${providerEventId}:credit`, providerEventId, order.id, order.total_amount, payment.id),
          ] : []),
        ]);
        return json({ received: true });
      }

      // ─── Authenticated Customer Routes ───────────────────────────────
      if (path === "/api/orders" && method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return err("Authentication required", 401);
        if (!user.is_verified) return err("Please verify your account first", 403);
        const body = await parseJson<{
          items: { product_id: number; quantity: number }[];
          payment_method: "ONLINE";
          shipping_address: string;
          contact_phone?: string;
          gift_note?: string;
        }>(request);

        if (body.payment_method !== "ONLINE") return err("Only online payment is currently available", 400);
        const addressPin = (body.shipping_address || "").match(/\b273\d{3}\b/);
        if (!addressPin) return err("Checkout is currently available for Gorakhpur PIN codes (273xxx) only", 400);
        if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
          return err("Cart must contain between 1 and 50 products", 400);
        }
        const quantities = new Map<number, number>();
        for (const item of body.items) {
          const productId = Number(item.product_id);
          const quantity = Number(item.quantity);
          if (!Number.isSafeInteger(productId) || productId < 1 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
            return err("Each product must have a valid ID and quantity between 1 and 99", 400);
          }
          quantities.set(productId, (quantities.get(productId) || 0) + quantity);
        }
        if ([...quantities.values()].some((quantity) => quantity > 99)) {
          return err("A product quantity cannot exceed 99", 400);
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

        let subtotal = 0;
        const resolved: Array<{ prod: Record<string, unknown>; qty: number }> = [];
        for (const [productId, quantity] of quantities) {
          const prod = await env.DB.prepare("SELECT * FROM products WHERE id = ? AND is_approved = 1 AND is_active = 1")
            .bind(productId)
            .first<Record<string, unknown>>();
          if (!prod) return err(`Product ${productId} unavailable`, 404);
          if (Number(prod.stock_qty) < quantity) return err(`Insufficient stock for ${prod.name}`, 400);
          subtotal += Number(prod.selling_price) * quantity;
          resolved.push({ prod, qty: quantity });
        }

        // Browser checkout callbacks are not proof of payment. Only a server-verified
        // gateway webhook/capture flow may mark an online order as paid.
        const [deliveryFeeRow, taxRateRow] = await Promise.all([
          env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_delivery_fee'").first<{ value: string }>(),
          env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_tax_rate'").first<{ value: string }>(),
        ]);
        const deliveryFee = Math.max(0, Number(deliveryFeeRow?.value || 55));
        const taxRate = Math.max(0, Math.min(100, Number(taxRateRow?.value || 0)));
        const taxAmount = Math.round(subtotal * taxRate) / 100;
        const total = Math.round((subtotal + taxAmount + deliveryFee) * 100) / 100;
        const payStatus = "PAYMENT_PENDING";
        const orderRes = await env.DB.prepare(
          `INSERT INTO orders (customer_id, total_amount, tax_amount, delivery_fee, payment_method, payment_status, order_status, shipping_address, gift_note)
           VALUES (?, ?, ?, ?, 'ONLINE', ?, 'PLACED', ?, ?)`
        )
          .bind(user.id, total, taxAmount, deliveryFee, payStatus, body.shipping_address.trim(), body.gift_note || null)
          .run();
        const orderId = Number(orderRes.meta.last_row_id);

        const stmts: D1PreparedStatement[] = [];
        const distAlerts = new Map<number, string[]>();
        let allocatedDeliveryFee = 0;
        for (const [index, { prod, qty }] of resolved.entries()) {
          const itemValue = Number(prod.selling_price) * qty;
          const itemDeliveryFee = index === resolved.length - 1
            ? Math.round((deliveryFee - allocatedDeliveryFee) * 100) / 100
            : Math.round((deliveryFee * itemValue / subtotal) * 100) / 100;
          allocatedDeliveryFee += itemDeliveryFee;
          stmts.push(
            env.DB.prepare("UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?").bind(qty, prod.id),
            env.DB.prepare(
              `INSERT INTO order_items (order_id, product_id, distributor_id, product_name, category_slug, unit_label, quantity, unit_price, base_cost, fulfillment_status, customer_delivery_fee)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
            ).bind(orderId, prod.id, prod.distributor_id, prod.name, prod.category_slug, prod.unit_label, qty, prod.selling_price, prod.base_cost, itemDeliveryFee)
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
          tax_amount: order?.tax_amount,
          delivery_fee: order?.delivery_fee,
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
          const { results: refunds } = await env.DB.prepare("SELECT id, amount, status, reason, gateway_reference, created_at FROM refunds WHERE order_id = ? ORDER BY id DESC")
            .bind(o.id).all();
          out.push({
            id: o.id,
            total_amount: o.total_amount,
            tax_amount: o.tax_amount ?? 0,
            delivery_fee: o.delivery_fee ?? 55,
            payment_method: o.payment_method,
            payment_status: o.payment_status,
            order_status: o.order_status,
            shipping_address: o.shipping_address,
            gift_note: o.gift_note,
            created_at: o.created_at,
            cancel_seconds_left: cancelSecondsLeft(String(o.created_at), String(o.order_status)),
            items,
            refunds,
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
        const statements = [
          ...items.map((it) => env.DB.prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?").bind(it.quantity, it.product_id)),
          env.DB.prepare("UPDATE orders SET order_status = 'CANCELLED' WHERE id = ?").bind(orderId),
        ];
        const refundStatus = order.payment_status === "PAID" ? "PENDING" : null;
        if (refundStatus) {
          statements.push(env.DB.prepare("INSERT INTO refunds (order_id, amount, status, reason) VALUES (?, ?, 'PENDING', 'Customer cancellation within cancellation window')")
            .bind(orderId, order.total_amount));
        }
        await env.DB.batch(statements);
        return json({ order_id: orderId, order_status: "CANCELLED", refund_status: refundStatus });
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
              unit_price: it.unit_price,
              earning: Math.round(Number(it.unit_price) * Number(it.quantity) * 0.85 * 100) / 100,
              customer_delivery_fee: it.customer_delivery_fee,
              base_cost: it.base_cost,
              fulfillment_status: it.fulfillment_status,
              porter_booking_reference: it.porter_booking_reference,
              porter_quoted_fare: it.porter_quoted_fare,
              porter_actual_fare: it.porter_actual_fare,
              porter_cost_verified: Boolean(it.porter_cost_verified),
              delivery_proof_url: it.delivery_proof_url,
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
          const row = await env.DB.prepare(
            `SELECT oi.id, o.payment_status FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE oi.id = ? AND oi.distributor_id = ?`
          )
            .bind(itemId, dist.id)
            .first<{ id: number; payment_status: string }>();
          if (!row) return err("Order item not found", 404);
          if (row.payment_status !== "PAID") return err("Order must be paid before dispatch", 400);
          await env.DB.prepare("UPDATE order_items SET fulfillment_status = 'DISPATCHED' WHERE id = ?").bind(itemId).run();
          return json({ order_item_id: itemId, fulfillment_status: "DISPATCHED" });
        }

        const deliveryMatch = path.match(/^\/api\/distributor\/orders\/(\d+)\/delivery$/);
        if (deliveryMatch && method === "PATCH") {
          const itemId = Number(deliveryMatch[1]);
          const body = await parseJson<{
            fulfillment_status: string;
            porter_booking_reference?: string;
            porter_quoted_fare?: number;
            porter_actual_fare?: number;
            delivery_proof_url?: string;
          }>(request);
          const item = await env.DB.prepare(
            `SELECT oi.id, oi.fulfillment_status, oi.porter_booking_reference, oi.porter_quoted_fare,
                    oi.porter_actual_fare, oi.delivery_proof_url, o.payment_status
             FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE oi.id = ? AND oi.distributor_id = ?`
          ).bind(itemId, dist.id).first<Record<string, unknown>>();
          if (!item) return err("Order item not found", 404);
          if (item.payment_status !== "PAID") return err("Order must be paid before fulfillment", 400);
          const allowed = ["PROCESSING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED"];
          if (!allowed.includes(body.fulfillment_status)) return err("Invalid delivery status", 400);
          const nextStatus: Record<string, string[]> = {
            PENDING: ["PROCESSING"],
            PROCESSING: ["READY_FOR_PICKUP"],
            READY_FOR_PICKUP: ["OUT_FOR_DELIVERY"],
            OUT_FOR_DELIVERY: ["DELIVERED", "DELIVERY_FAILED"],
          };
          if (!nextStatus[String(item.fulfillment_status)]?.includes(body.fulfillment_status)) return err("Delivery status must follow the fulfillment steps", 400);
          if (["DELIVERED", "DELIVERY_FAILED"].includes(String(item.fulfillment_status))) return err("Delivery is already complete; contact admin for corrections", 400);
          const bookingRef = String(body.porter_booking_reference || item.porter_booking_reference || "").trim();
          const quotedFare = body.porter_quoted_fare ?? Number(item.porter_quoted_fare || 0);
          const actualFare = body.porter_actual_fare ?? (item.porter_actual_fare === null ? null : Number(item.porter_actual_fare));
          const proof = String(body.delivery_proof_url || item.delivery_proof_url || "").trim();
          if (["READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"].includes(body.fulfillment_status) && (!bookingRef || !Number.isFinite(quotedFare) || quotedFare < 0)) {
            return err("Add the Porter booking reference and quoted fare before pickup", 400);
          }
          if (body.fulfillment_status === "DELIVERED" && (actualFare === null || !Number.isFinite(actualFare) || actualFare < 0 || proof.length < 6)) {
            return err("Record the actual Porter fare and delivery proof before marking delivered", 400);
          }
          await env.DB.prepare(
            `UPDATE order_items SET fulfillment_status = ?, porter_booking_reference = ?, porter_quoted_fare = ?,
             porter_actual_fare = ?, delivery_proof_url = ?, delivered_at = CASE WHEN ? = 'DELIVERED' THEN CURRENT_TIMESTAMP ELSE delivered_at END
             WHERE id = ? AND distributor_id = ?`
          ).bind(body.fulfillment_status, bookingRef || null, quotedFare || null, actualFare, proof || null, body.fulfillment_status, itemId, dist.id).run();
          return json({ order_item_id: itemId, fulfillment_status: body.fulfillment_status });
        }

        if (path === "/api/distributor/payouts" && method === "GET") {
          const { results: payouts } = await env.DB.prepare("SELECT * FROM payouts WHERE distributor_id = ? ORDER BY id DESC")
            .bind(dist.id)
            .all<Record<string, unknown>>();
          const earnedRow = await env.DB.prepare(
            "SELECT COALESCE(SUM(net_payable), 0) as total FROM settlement_batches WHERE distributor_id = ? AND status IN ('PENDING_APPROVAL','APPROVED','PAID')"
          )
            .bind(dist.id)
            .first<{ total: number }>();
          const reviewRow = await env.DB.prepare(
            "SELECT COALESCE(SUM(net_payable), 0) as total FROM settlement_batches WHERE distributor_id = ? AND status = 'PENDING_APPROVAL'"
          ).bind(dist.id).first<{ total: number }>();
          const approvedRow = await env.DB.prepare(
            "SELECT COALESCE(SUM(net_payable), 0) as total FROM settlement_batches WHERE distributor_id = ? AND status = 'APPROVED'"
          ).bind(dist.id).first<{ total: number }>();
          const earned = Number(earnedRow?.total || 0);
          const paid = payouts.filter((p) => p.status === "PAID").reduce((s, p) => s + Number(p.amount || 0), 0);
          return json({
            total_earned: Math.round(earned * 100) / 100,
            total_paid: Math.round(paid * 100) / 100,
            pending_balance: Math.round(Number(approvedRow?.total || 0) * 100) / 100,
            pending_review: Math.round(Number(reviewRow?.total || 0) * 100) / 100,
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
          const rev = await env.DB.prepare(
            "SELECT COALESCE(SUM(total_amount), 0) as v FROM orders WHERE payment_method = 'ONLINE' AND payment_status = 'PAID'"
          ).first<{ v: number }>();
          const ord = await env.DB.prepare("SELECT COUNT(*) as v FROM orders").first<{ v: number }>();
          const cust = await env.DB.prepare("SELECT COUNT(*) as v FROM users WHERE role = 'customer' AND deleted_at IS NULL").first<{ v: number }>();
          const dist = await env.DB.prepare("SELECT COUNT(*) as v FROM users WHERE role = 'distributor' AND deleted_at IS NULL").first<{ v: number }>();
          const { results: cats } = await env.DB.prepare("SELECT slug, name FROM categories").all<{ slug: string; name: string }>();
          const catSales = [];
          for (const c of cats) {
            const r = await env.DB.prepare(
              `SELECT COALESCE(SUM(oi.unit_price * oi.quantity), 0) as rev, COALESCE(SUM(oi.quantity), 0) as qty
               FROM order_items oi JOIN orders o ON o.id = oi.order_id
               WHERE oi.category_slug = ? AND o.payment_method = 'ONLINE' AND o.payment_status = 'PAID'`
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
            const e = await env.DB.prepare(
              "SELECT COALESCE(SUM(net_payable), 0) as v FROM settlement_batches WHERE distributor_id = ? AND status IN ('PENDING_APPROVAL','APPROVED','PAID')"
            )
              .bind(d.id)
              .first<{ v: number }>();
            const p = await env.DB.prepare("SELECT COALESCE(SUM(amount), 0) as v FROM payouts WHERE distributor_id = ? AND status = 'PAID'")
              .bind(d.id)
              .first<{ v: number }>();
            const earned = Number(e?.v || 0);
            const paid = Number(p?.v || 0);
            const pending = await env.DB.prepare("SELECT COALESCE(SUM(net_payable), 0) as v FROM settlement_batches WHERE distributor_id = ? AND status = 'APPROVED'")
              .bind(d.id).first<{ v: number }>();
            const pendingReview = await env.DB.prepare("SELECT COALESCE(SUM(net_payable), 0) as v FROM settlement_batches WHERE distributor_id = ? AND status = 'PENDING_APPROVAL'")
              .bind(d.id).first<{ v: number }>();
            out.push({
              id: d.id,
              name: d.name,
              email: d.email,
              phone: d.phone,
              internal_partner_name: d.internal_partner_name,
              is_verified: Boolean(d.is_verified),
              is_active: Boolean(d.is_active),
              deleted_at: d.deleted_at,
              total_earned: Math.round(earned * 100) / 100,
              total_paid: Math.round(paid * 100) / 100,
              pending_balance: Math.round(Number(pending?.v || 0) * 100) / 100,
              pending_review: Math.round(Number(pendingReview?.v || 0) * 100) / 100,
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
              deleted_at: c.deleted_at,
              created_at: c.created_at,
              order_count: Number(stats?.cnt || 0),
              total_spent: Math.round(Number(stats?.spent || 0) * 100) / 100,
            });
          }
          return json(out);
        }

        const userDeleteMatch = path.match(/^\/api\/admin\/users\/(\d+)$/);
        if (userDeleteMatch && method === "DELETE") {
          const userId = Number(userDeleteMatch[1]);
          const target = await env.DB.prepare("SELECT id, role, deleted_at FROM users WHERE id = ?")
            .bind(userId)
            .first<{ id: number; role: string; deleted_at: string | null }>();
          if (!target) return err("Account not found", 404);
          if (target.role !== "customer" && target.role !== "distributor") {
            return err("Only customer and distributor accounts can be deleted", 403);
          }
          if (target.deleted_at) return err("This account has already been deleted", 409);

          const deletedAt = new Date().toISOString();
          const email = `deleted_${userId}_${Date.now()}@deleted.buymecart.local`;
          const passwordHash = await hashPassword(crypto.randomUUID());
          const deletedAccountCheck = `EXISTS (
            SELECT 1 FROM users
            WHERE id = ? AND role IN ('customer', 'distributor') AND deleted_at IS NOT NULL
          )`;
          const results = await env.DB.batch([
            env.DB.prepare(
              `UPDATE users
               SET name = 'Deleted Account', email = ?, phone = NULL, password_hash = ?,
                   is_verified = 0, is_active = 0, verification_code = NULL,
                   internal_partner_name = NULL, two_factor_secret = NULL,
                   two_factor_enabled = 0, two_factor_attempts = 0,
                   two_factor_locked_until = NULL, password_reset_token_hash = NULL,
                   password_reset_expires_at = NULL, deleted_at = ?
               WHERE id = ? AND role IN ('customer', 'distributor') AND deleted_at IS NULL
                 AND (
                   role != 'customer' OR NOT EXISTS (
                     SELECT 1 FROM orders
                     WHERE customer_id = users.id
                       AND order_status NOT IN ('DELIVERED', 'CANCELLED')
                   )
                 )
                 AND (
                   role != 'distributor' OR NOT EXISTS (
                     SELECT 1 FROM order_items oi
                     JOIN orders o ON o.id = oi.order_id
                     WHERE oi.distributor_id = users.id
                       AND o.order_status NOT IN ('DELIVERED', 'CANCELLED')
                   )
                 )`
            ).bind(email, passwordHash, deletedAt, userId),
            env.DB.prepare(
              `DELETE FROM user_addresses WHERE user_id = ? AND ${deletedAccountCheck}`
            ).bind(userId, userId),
            env.DB.prepare(
              `DELETE FROM reviews WHERE user_id = ? AND ${deletedAccountCheck}`
            ).bind(userId, userId),
            env.DB.prepare(
              `DELETE FROM user_ratings
               WHERE (rater_id = ? OR target_user_id = ?) AND ${deletedAccountCheck}`
            ).bind(userId, userId, userId),
            env.DB.prepare(
              `DELETE FROM alerts
               WHERE (recipient_id = ? OR order_id IN (
                 SELECT id FROM orders WHERE customer_id = ?
               )) AND ${deletedAccountCheck}`
            ).bind(userId, userId, userId),
            env.DB.prepare(
              `DELETE FROM support_conversations WHERE user_id = ? AND ${deletedAccountCheck}`
            ).bind(userId, userId),
            env.DB.prepare(
              `UPDATE orders SET shipping_address = '[address removed]', gift_note = NULL
               WHERE customer_id = ?
                 AND EXISTS (
                   SELECT 1 FROM users
                   WHERE id = ? AND role = 'customer' AND deleted_at IS NOT NULL
                 )`
            ).bind(userId, userId),
            env.DB.prepare(
              `UPDATE products SET is_active = 0
               WHERE distributor_id = ?
                 AND EXISTS (
                   SELECT 1 FROM users
                   WHERE id = ? AND role = 'distributor' AND deleted_at IS NOT NULL
                 )`
            ).bind(userId, userId),
          ]);

          if (!results[0].meta.changes) {
            const activeOrders = target.role === "customer"
              ? await env.DB.prepare(
                  "SELECT COUNT(*) as count FROM orders WHERE customer_id = ? AND order_status NOT IN ('DELIVERED', 'CANCELLED')"
                ).bind(userId).first<{ count: number }>()
              : await env.DB.prepare(
                  `SELECT COUNT(*) as count FROM order_items oi
                   JOIN orders o ON o.id = oi.order_id
                   WHERE oi.distributor_id = ? AND o.order_status NOT IN ('DELIVERED', 'CANCELLED')`
                ).bind(userId).first<{ count: number }>();
            if (Number(activeOrders?.count || 0) > 0) {
              return err("Complete or cancel this account's open orders before deleting it", 409);
            }
            return err("Account could not be deleted", 409);
          }

          return json({ id: userId, deleted: true, deleted_at: deletedAt });
        }

        const userStatusMatch = path.match(/^\/api\/admin\/users\/(\d+)\/status$/);
        if (userStatusMatch && method === "PATCH") {
          const userId = Number(userStatusMatch[1]);
          const body = await parseJson<{ is_active: boolean }>(request);
          const target = await env.DB.prepare("SELECT role, deleted_at FROM users WHERE id = ?")
            .bind(userId)
            .first<{ role: string; deleted_at: string | null }>();
          if (!target || (target.role !== "customer" && target.role !== "distributor")) {
            return err("Account not found", 404);
          }
          if (target.deleted_at) return err("Deleted accounts cannot be reactivated", 409);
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

        const porterVerifyMatch = path.match(/^\/api\/admin\/order-items\/(\d+)\/porter-verify$/);
        if (porterVerifyMatch && method === "PATCH") {
          const itemId = Number(porterVerifyMatch[1]);
          const body = await parseJson<{ verified: boolean; approval_reference?: string }>(request);
          const item = await env.DB.prepare(
            "SELECT id, porter_booking_reference, porter_actual_fare, delivery_proof_url, fulfillment_status FROM order_items WHERE id = ?"
          ).bind(itemId).first<Record<string, unknown>>();
          if (!item) return err("Order item not found", 404);
          if (body.verified && (item.fulfillment_status !== "DELIVERED" || !item.porter_booking_reference || item.porter_actual_fare === null || !item.delivery_proof_url)) {
            return err("Delivered status, booking reference, actual fare, and proof are required for verification", 400);
          }
          await env.DB.prepare("UPDATE order_items SET porter_cost_verified = ? WHERE id = ?").bind(body.verified ? 1 : 0, itemId).run();
          return json({ order_item_id: itemId, porter_cost_verified: Boolean(body.verified), approval_reference: body.approval_reference || String(admin.id) });
        }

        if (path === "/api/admin/orders" && method === "GET") {
          const { results: orders } = await env.DB.prepare(
            "SELECT o.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email FROM orders o JOIN users u ON o.customer_id = u.id ORDER BY o.id DESC"
          ).all<Record<string, unknown>>();
          const res = [];
          for (const o of orders) {
            const { results: items } = await env.DB.prepare(
              "SELECT id AS order_item_id, distributor_id, product_name, unit_label, quantity, unit_price, fulfillment_status, customer_delivery_fee, porter_booking_reference, porter_quoted_fare, porter_actual_fare, porter_cost_verified, delivery_proof_url, delivered_at FROM order_items WHERE order_id = ?"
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
              tax_amount: o.tax_amount ?? 0,
              delivery_fee: o.delivery_fee ?? 55,
              payment_method: o.payment_method,
              payment_status: o.payment_status,
              order_status: o.order_status,
              created_at: o.created_at,
              items,
            });
          }
          return json(res);
        }

        const adminPaymentMatch = path.match(/^\/api\/admin\/orders\/(\d+)\/payment$/);
        if (adminPaymentMatch && method === "PATCH") {
          const orderId = Number(adminPaymentMatch[1]);
          const body = await parseJson<{ payment_reference?: string }>(request);
          const paymentReference = String(body.payment_reference || "").trim();
          if (paymentReference.length < 4 || paymentReference.length > 120) return err("Enter the payment transaction reference", 400);
          const order = await env.DB.prepare("SELECT id, payment_method, payment_status, order_status FROM orders WHERE id = ?")
            .bind(orderId)
            .first<{ id: number; payment_method: string; payment_status: string; order_status: string }>();
          if (!order) return err("Order not found", 404);
          if (order.order_status === "CANCELLED") return err("Cannot confirm payment for a cancelled order", 400);
          if (order.payment_method !== "ONLINE" || order.payment_status !== "PAYMENT_PENDING") {
            return err("Only pending online payments can be confirmed", 400);
          }
          const group = `admin-confirm:${orderId}:${paymentReference}`;
          await env.DB.batch([
            env.DB.prepare("UPDATE orders SET payment_status = 'PAID', payment_reference = ? WHERE id = ? AND payment_status = 'PAYMENT_PENDING'").bind(paymentReference, orderId),
            env.DB.prepare("INSERT INTO payment_events (provider, provider_event_id, payment_reference, order_id, event_type, payload) VALUES ('ADMIN_RECONCILIATION', ?, ?, ?, 'payment.confirmed', ?)").bind(group, paymentReference, orderId, JSON.stringify({ admin_id: admin.id, verified_manually: true })),
            env.DB.prepare("INSERT INTO financial_ledger (entry_id, transaction_group_id, order_id, transaction_type, account_code, side, amount, payment_reference, approval_reference) VALUES (?, ?, ?, 'CUSTOMER_COLLECTION', 'GATEWAY_CLEARING', 'DEBIT', ?, ?, ?), (?, ?, ?, 'CUSTOMER_COLLECTION', 'MARKETPLACE_FUNDS', 'CREDIT', ?, ?, ?)")
              .bind(`${group}:debit`, group, orderId, order.total_amount, paymentReference, String(admin.id), `${group}:credit`, group, orderId, order.total_amount, paymentReference, String(admin.id)),
          ]);
          return json({ order_id: orderId, payment_status: "PAID" });
        }

        const adminOrdStatusMatch = path.match(/^\/api\/admin\/orders\/(\d+)\/status$/);
        if (adminOrdStatusMatch && method === "PATCH") {
          const orderId = Number(adminOrdStatusMatch[1]);
          const body = await parseJson<{ order_status: string }>(request);
          const allowedStatuses = ["PLACED", "PACKED", "DISPATCHED", "DELIVERED", "CANCELLED"];
          if (!allowedStatuses.includes(body.order_status)) return err("Invalid order status", 400);
          const order = await env.DB.prepare("SELECT id, payment_status FROM orders WHERE id = ?").bind(orderId).first<{ id: number; payment_status: string }>();
          if (!order) return err("Order not found", 404);
          if (["PACKED", "DISPATCHED", "DELIVERED"].includes(body.order_status) && order.payment_status !== "PAID") {
            return err("Order must be paid before fulfillment", 400);
          }
          await env.DB.prepare("UPDATE orders SET order_status = ? WHERE id = ?").bind(body.order_status, orderId).run();
          return json({ order_id: orderId, order_status: body.order_status });
        }

        if (path === "/api/admin/settlements" && method === "GET") {
          const { results } = await env.DB.prepare(
            `SELECT sb.*, u.name AS distributor_name, u.internal_partner_name
             FROM settlement_batches sb JOIN users u ON u.id = sb.distributor_id ORDER BY sb.business_date DESC, sb.id DESC`
          ).all<Record<string, unknown>>();
          const detailed = [];
          for (const batch of results) {
            const { results: items } = await env.DB.prepare(
              `SELECT si.order_item_id, oi.order_id, oi.product_name, si.product_value, si.commission_amount,
                      si.distributor_share, si.delivery_reimbursement
               FROM settlement_items si JOIN order_items oi ON oi.id = si.order_item_id
               WHERE si.settlement_batch_id = ? ORDER BY oi.order_id, oi.id`
            ).bind(batch.id).all<Record<string, unknown>>();
            detailed.push({ ...batch, items });
          }
          return json(detailed);
        }

        if (path === "/api/admin/refunds" && method === "GET") {
          const { results } = await env.DB.prepare(
            `SELECT r.*, o.payment_reference, o.gateway_order_id, u.name AS customer_name, u.email AS customer_email
             FROM refunds r JOIN orders o ON o.id = r.order_id JOIN users u ON u.id = o.customer_id
             ORDER BY r.created_at DESC`
          ).all<Record<string, unknown>>();
          return json(results);
        }

        const refundCompleteMatch = path.match(/^\/api\/admin\/refunds\/(\d+)\/complete$/);
        if (refundCompleteMatch && method === "POST") {
          const refundId = Number(refundCompleteMatch[1]);
          const body = await parseJson<{ manual_reference?: string }>(request);
          const refund = await env.DB.prepare(
            `SELECT r.*, o.payment_reference, o.gateway_order_id, o.total_amount
             FROM refunds r JOIN orders o ON o.id = r.order_id WHERE r.id = ?`
          ).bind(refundId).first<Record<string, unknown>>();
          if (!refund) return err("Refund request not found", 404);
          if (refund.status !== "PENDING") return err("Refund request is not pending", 400);
          let refundReference = String(body.manual_reference || "").trim();
          let accountCode = "CASH_AT_BANK";
          if (refund.gateway_order_id && refund.payment_reference && env.RAZORPAY_KEY_SECRET) {
            const key = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pg_key_id'").first<{ value: string }>();
            if (!key?.value) return err("Razorpay key is not configured", 503);
            const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(String(refund.payment_reference))}/refund`, {
              method: "POST",
              headers: { Authorization: `Basic ${btoa(`${key.value}:${env.RAZORPAY_KEY_SECRET}`)}`, "Content-Type": "application/json" },
              body: JSON.stringify({ amount: Math.round(Number(refund.amount) * 100), notes: { local_refund_id: String(refundId) } }),
            });
            const result = (await response.json()) as { id?: string; error?: { description?: string } };
            if (!response.ok || !result.id) return err(result.error?.description || "Gateway refund failed", 502);
            refundReference = result.id;
            accountCode = "GATEWAY_CLEARING";
          }
          if (refundReference.length < 4 || refundReference.length > 120) return err("Enter a refund transaction reference", 400);
          const group = `refund:${refundId}`;
          const completedTotal = await env.DB.prepare("SELECT COALESCE(SUM(amount), 0) as amount FROM refunds WHERE order_id = ? AND status = 'COMPLETED'")
            .bind(refund.order_id).first<{ amount: number }>();
          const nextRefundTotal = Number(completedTotal?.amount || 0) + Number(refund.amount);
          const nextPaymentStatus = nextRefundTotal >= Number(refund.total_amount) ? "REFUNDED" : "PARTIALLY_REFUNDED";
          await env.DB.batch([
            env.DB.prepare("UPDATE refunds SET status = 'COMPLETED', gateway_reference = ?, approved_by = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'PENDING'")
              .bind(refundReference, admin.id, refundId),
            env.DB.prepare("UPDATE orders SET payment_status = ? WHERE id = ?").bind(nextPaymentStatus, refund.order_id),
            env.DB.prepare("INSERT INTO financial_ledger (entry_id, transaction_group_id, order_id, transaction_type, account_code, side, amount, payment_reference, approval_reference, reversal_reference) VALUES (?, ?, ?, 'CUSTOMER_REFUND', 'CUSTOMER_REFUNDS', 'DEBIT', ?, ?, ?, ?), (?, ?, ?, 'CUSTOMER_REFUND', ?, 'CREDIT', ?, ?, ?, ?)")
              .bind(`${group}:debit`, group, refund.order_id, refund.amount, refundReference, String(admin.id), String(refund.order_id), `${group}:credit`, group, refund.order_id, accountCode, refund.amount, refundReference, String(admin.id), String(refund.order_id)),
          ]);
          return json({ refund_id: refundId, status: "COMPLETED", gateway_reference: refundReference, payment_status: nextPaymentStatus });
        }

        if (path === "/api/admin/settlements/generate" && method === "POST") {
          const body = await parseJson<{ business_date?: string }>(request);
          const businessDate = String(body.business_date || new Date().toISOString().slice(0, 10));
          if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) return err("Business date must use YYYY-MM-DD", 400);
          const { results: eligible } = await env.DB.prepare(
            `SELECT oi.id, oi.distributor_id, oi.unit_price, oi.quantity, oi.customer_delivery_fee,
                    oi.porter_actual_fare, o.id AS order_id
             FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE o.payment_method = 'ONLINE' AND o.payment_status = 'PAID' AND o.order_status = 'DELIVERED'
               AND oi.fulfillment_status = 'DELIVERED' AND oi.porter_cost_verified = 1
               AND date(oi.delivered_at) = ?
               AND oi.id NOT IN (SELECT order_item_id FROM settlement_items)`
          ).bind(businessDate).all<Record<string, number>>();
          if (!eligible.length) return err("No paid, delivered, Porter-verified items are eligible for this date", 400);
          const grouped = new Map<number, typeof eligible>();
          for (const item of eligible) grouped.set(item.distributor_id, [...(grouped.get(item.distributor_id) || []), item]);
          const created: Array<{ id: number; distributor_id: number; net_payable: number }> = [];
          for (const [distributorId, items] of grouped) {
            const existing = await env.DB.prepare("SELECT id FROM settlement_batches WHERE distributor_id = ? AND business_date = ?")
              .bind(distributorId, businessDate).first();
            if (existing) continue;
            const productValue = items.reduce((sum, item) => sum + Math.round(item.unit_price * item.quantity * 100) / 100, 0);
            const commission = Math.round(productValue * 0.15 * 100) / 100;
            const deliveryReimbursement = items.reduce((sum, item) => sum + Number(item.porter_actual_fare || 0), 0);
            const netPayable = Math.round((productValue - commission + deliveryReimbursement) * 100) / 100;
            const result = await env.DB.prepare(
              `INSERT INTO settlement_batches (distributor_id, business_date, product_value, commission_amount, delivery_reimbursement, net_payable)
               VALUES (?, ?, ?, ?, ?, ?)`
            ).bind(distributorId, businessDate, productValue, commission, deliveryReimbursement, netPayable).run();
            const batchId = Number(result.meta.last_row_id);
            const itemStatements = items.map((item) => {
              const value = Math.round(item.unit_price * item.quantity * 100) / 100;
              const itemCommission = Math.round(value * 0.15 * 100) / 100;
              return env.DB.prepare(
                `INSERT INTO settlement_items (settlement_batch_id, order_item_id, product_value, commission_amount, distributor_share, delivery_reimbursement)
                 VALUES (?, ?, ?, ?, ?, ?)`
              ).bind(batchId, item.id, value, itemCommission, Math.round((value - itemCommission) * 100) / 100, Number(item.porter_actual_fare || 0));
            });
            if (itemStatements.length) await env.DB.batch(itemStatements);
            created.push({ id: batchId, distributor_id: distributorId, net_payable: netPayable });
          }
          return json({ business_date: businessDate, batches: created }, 201);
        }

        const settlementApproveMatch = path.match(/^\/api\/admin\/settlements\/(\d+)\/approve$/);
        if (settlementApproveMatch && method === "PATCH") {
          const batchId = Number(settlementApproveMatch[1]);
          const body = await parseJson<{ approval_reference: string; approved_adjustments?: number; deductions?: number }>(request);
          const approvalReference = String(body.approval_reference || "").trim();
          if (approvalReference.length < 4 || approvalReference.length > 120) return err("Enter an approval reference", 400);
          const batch = await env.DB.prepare("SELECT * FROM settlement_batches WHERE id = ?").bind(batchId).first<Record<string, unknown>>();
          if (!batch) return err("Settlement batch not found", 404);
          if (batch.status !== "PENDING_APPROVAL") return err("Settlement batch is not awaiting approval", 400);
          const approvedAdjustments = Math.round(Number(body.approved_adjustments || 0) * 100) / 100;
          const deductions = Math.round(Number(body.deductions || 0) * 100) / 100;
          if (!Number.isFinite(approvedAdjustments) || approvedAdjustments < 0 || !Number.isFinite(deductions) || deductions < 0) return err("Adjustments and deductions must be non-negative amounts", 400);
          const netPayable = Math.round((Number(batch.net_payable) + approvedAdjustments - deductions) * 100) / 100;
          if (netPayable < 0) return err("Deductions cannot exceed the batch payable", 400);
          const items = await env.DB.prepare(
            `SELECT si.*, oi.order_id, oi.customer_delivery_fee, oi.porter_actual_fare
             FROM settlement_items si JOIN order_items oi ON oi.id = si.order_item_id WHERE si.settlement_batch_id = ?`
          ).bind(batchId).all<Record<string, number>>();
          const ledger: D1PreparedStatement[] = [];
          for (const item of items.results) {
            const productGroup = `settlement:${batchId}:item:${item.order_item_id}:product`;
            ledger.push(env.DB.prepare(
              `INSERT INTO financial_ledger (entry_id, transaction_group_id, order_id, distributor_id, transaction_type, account_code, side, amount, settlement_batch_id, approval_reference)
               VALUES (?, ?, ?, ?, 'PRODUCT_SETTLEMENT', 'MARKETPLACE_FUNDS', 'DEBIT', ?, ?, ?),
                      (?, ?, ?, ?, 'PLATFORM_COMMISSION', 'COMMISSION_INCOME', 'CREDIT', ?, ?, ?),
                      (?, ?, ?, ?, 'DISTRIBUTOR_PAYABLE', 'DISTRIBUTOR_PAYABLE', 'CREDIT', ?, ?, ?)`
            ).bind(`${productGroup}:1`, productGroup, item.order_id, batch.distributor_id, item.product_value, batchId, approvalReference,
              `${productGroup}:2`, productGroup, item.order_id, batch.distributor_id, item.commission_amount, batchId, approvalReference,
              `${productGroup}:3`, productGroup, item.order_id, batch.distributor_id, item.distributor_share, batchId, approvalReference));
            const reimbursement = Number(item.delivery_reimbursement || 0);
            if (reimbursement > 0) {
              const collection = Number(item.customer_delivery_fee || 0);
              const logisticsGroup = `settlement:${batchId}:item:${item.order_item_id}:delivery`;
              const covered = Math.min(collection, reimbursement);
              if (covered > 0) ledger.push(env.DB.prepare(
                `INSERT INTO financial_ledger (entry_id, transaction_group_id, order_id, distributor_id, transaction_type, account_code, side, amount, settlement_batch_id, approval_reference)
                 VALUES (?, ?, ?, ?, 'DELIVERY_REIMBURSEMENT', 'DELIVERY_COLLECTION', 'DEBIT', ?, ?, ?),
                        (?, ?, ?, ?, 'DELIVERY_REIMBURSEMENT', 'DISTRIBUTOR_PAYABLE', 'CREDIT', ?, ?, ?)`
              ).bind(`${logisticsGroup}:collection-debit`, logisticsGroup, item.order_id, batch.distributor_id, covered, batchId, approvalReference,
                `${logisticsGroup}:seller-credit`, logisticsGroup, item.order_id, batch.distributor_id, covered, batchId, approvalReference));
              if (reimbursement > collection) ledger.push(env.DB.prepare(
                `INSERT INTO financial_ledger (entry_id, transaction_group_id, order_id, distributor_id, transaction_type, account_code, side, amount, settlement_batch_id, approval_reference)
                 VALUES (?, ?, ?, ?, 'DELIVERY_OVERRUN', 'LOGISTICS_EXPENSE', 'DEBIT', ?, ?, ?),
                        (?, ?, ?, ?, 'DELIVERY_OVERRUN', 'DISTRIBUTOR_PAYABLE', 'CREDIT', ?, ?, ?)`
              ).bind(`${logisticsGroup}:overrun-debit`, logisticsGroup, item.order_id, batch.distributor_id, reimbursement - collection, batchId, approvalReference,
                `${logisticsGroup}:overrun-credit`, logisticsGroup, item.order_id, batch.distributor_id, reimbursement - collection, batchId, approvalReference));
            }
          }
          if (approvedAdjustments > 0) {
            const group = `settlement:${batchId}:approved-adjustment`;
            ledger.push(env.DB.prepare("INSERT INTO financial_ledger (entry_id, transaction_group_id, distributor_id, transaction_type, account_code, side, amount, settlement_batch_id, approval_reference) VALUES (?, ?, ?, 'APPROVED_ADJUSTMENT', 'ADJUSTMENT_EXPENSE', 'DEBIT', ?, ?, ?), (?, ?, ?, 'APPROVED_ADJUSTMENT', 'DISTRIBUTOR_PAYABLE', 'CREDIT', ?, ?, ?)")
              .bind(`${group}:debit`, group, batch.distributor_id, approvedAdjustments, batchId, approvalReference, `${group}:credit`, group, batch.distributor_id, approvedAdjustments, batchId, approvalReference));
          }
          if (deductions > 0) {
            const group = `settlement:${batchId}:deduction`;
            ledger.push(env.DB.prepare("INSERT INTO financial_ledger (entry_id, transaction_group_id, distributor_id, transaction_type, account_code, side, amount, settlement_batch_id, approval_reference) VALUES (?, ?, ?, 'SETTLEMENT_DEDUCTION', 'DISTRIBUTOR_PAYABLE', 'DEBIT', ?, ?, ?), (?, ?, ?, 'SETTLEMENT_DEDUCTION', 'ADJUSTMENT_RECOVERY', 'CREDIT', ?, ?, ?)")
              .bind(`${group}:debit`, group, batch.distributor_id, deductions, batchId, approvalReference, `${group}:credit`, group, batch.distributor_id, deductions, batchId, approvalReference));
          }
          await env.DB.batch([
            env.DB.prepare("UPDATE settlement_batches SET status = 'APPROVED', approval_reference = ?, approved_adjustments = ?, deductions = ?, net_payable = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'PENDING_APPROVAL'").bind(approvalReference, approvedAdjustments, deductions, netPayable, batchId),
            ...ledger,
          ]);
          return json({ settlement_batch_id: batchId, status: "APPROVED" });
        }

        const settlementPayMatch = path.match(/^\/api\/admin\/settlements\/(\d+)\/pay$/);
        if (settlementPayMatch && method === "POST") {
          const batchId = Number(settlementPayMatch[1]);
          const body = await parseJson<{ payout_reference: string }>(request);
          const payoutReference = String(body.payout_reference || "").trim();
          if (payoutReference.length < 4 || payoutReference.length > 120) return err("Enter the actual payout transaction reference", 400);
          const batch = await env.DB.prepare("SELECT * FROM settlement_batches WHERE id = ?").bind(batchId).first<Record<string, unknown>>();
          if (!batch) return err("Settlement batch not found", 404);
          if (batch.status !== "APPROVED") return err("Settlement must be approved before payout", 400);
          await env.DB.batch([
            env.DB.prepare("UPDATE settlement_batches SET status = 'PAID', payout_reference = ?, paid_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'APPROVED'").bind(payoutReference, batchId),
            env.DB.prepare("INSERT INTO payouts (distributor_id, amount, status, reference_note, settlement_batch_id) VALUES (?, ?, 'PAID', ?, ?)").bind(batch.distributor_id, batch.net_payable, payoutReference, batchId),
            env.DB.prepare("INSERT INTO financial_ledger (entry_id, transaction_group_id, distributor_id, transaction_type, account_code, side, amount, settlement_batch_id, approval_reference) VALUES (?, ?, ?, 'DISTRIBUTOR_PAYOUT', 'DISTRIBUTOR_PAYABLE', 'DEBIT', ?, ?, ?), (?, ?, ?, 'DISTRIBUTOR_PAYOUT', 'CASH_AT_BANK', 'CREDIT', ?, ?, ?)")
              .bind(`settlement:${batchId}:payout:debit`, `settlement:${batchId}:payout`, batch.distributor_id, batch.net_payable, batchId, String(admin.id), `settlement:${batchId}:payout:credit`, `settlement:${batchId}:payout`, batch.distributor_id, batch.net_payable, batchId, String(admin.id)),
          ]);
          return json({ settlement_batch_id: batchId, status: "PAID", payout_reference: payoutReference });
        }

        if (path === "/api/admin/payouts" && method === "POST") {
          return err("Create, approve, and pay a settlement batch instead", 410);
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
