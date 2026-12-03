import { hashPassword } from "./crypto";

let seededPromise: Promise<void> | null = null;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    is_verified INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    verification_code TEXT,
    internal_partner_name TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    category_slug TEXT NOT NULL,
    distributor_id INTEGER NOT NULL,
    base_cost REAL NOT NULL DEFAULT 0,
    selling_price REAL NOT NULL DEFAULT 0,
    unit_label TEXT NOT NULL DEFAULT '500g',
    stock_qty INTEGER NOT NULL DEFAULT 50,
    raw_image_url TEXT,
    promo_image_url TEXT,
    promo_gif_url TEXT,
    selected_media_type TEXT NOT NULL DEFAULT 'promo_image',
    is_approved INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    total_amount REAL NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL,
    order_status TEXT NOT NULL DEFAULT 'PLACED',
    shipping_address TEXT NOT NULL,
    gift_note TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    distributor_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    category_slug TEXT NOT NULL,
    unit_label TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price REAL NOT NULL,
    base_cost REAL NOT NULL,
    fulfillment_status TEXT NOT NULL DEFAULT 'PENDING'
  )`,
  `CREATE TABLE IF NOT EXISTS payouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    distributor_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'PAID',
    reference_note TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    user_name TEXT NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    recipient_role TEXT NOT NULL,
    recipient_id INTEGER NOT NULL,
    channel TEXT NOT NULL,
    recipient_contact TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'SENT',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    subtitle TEXT,
    badge_text TEXT NOT NULL DEFAULT 'LIMITED OFFER',
    discount_percent INTEGER NOT NULL DEFAULT 15,
    category_slug TEXT DEFAULT 'all',
    created_by_id INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS user_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rater_id INTEGER NOT NULL,
    target_user_id INTEGER NOT NULL,
    order_id INTEGER,
    rating INTEGER NOT NULL,
    comment TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    data_base64 TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS user_addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    label TEXT NOT NULL DEFAULT 'Home',
    full_address TEXT NOT NULL,
    pincode TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
];

const CATEGORIES_SEED = [
  ["sweets-snacks", "Sweets & Snacks", "Fresh mithai, crispy namkeen, and hot evening snacks"],
  ["pickles", "Pickles & Condiments", "Traditional homemade achar, murabba, and chutneys"],
  ["gifts", "Gifts", "Curated festive hampers, greeting cards, and keepsakes"],
  ["toys", "Toys", "Educational STEM kits, plush toys, and family games"],
];

const PRODUCTS_SEED = [
  ["Kaju Katli Royale", "Pure cashew fudge crafted with silver leaf.", "sweets-snacks", "madanlal", 320, 449, "500g"],
  ["Desi Ghee Samosa Pack", "Crispy golden samosas with tangy tamarind chutney.", "sweets-snacks", "madanlal", 55, 89, "4 pcs"],
  ["Special Bikaneri Bhujia", "Crunchy spiced moth-bean namkeen.", "sweets-snacks", "madanlal", 110, 159, "400g"],
  ["Punjabi Mango Achar", "Sun-cured raw mango pickle in cold-pressed mustard oil.", "pickles", "chawla", 150, 229, "500g Jar"],
  ["Sweet & Tangy Amla Murabba", "Whole spiced Indian gooseberry preserve.", "pickles", "chawla", 175, 259, "500g Jar"],
  ["Festive Celebration Hamper", "Premium gift box with ribbon wrap and custom card.", "gifts", "gifts", 480, 749, "Gift Box"],
  ["Handcrafted Greeting & Mug Set", "Personalized ceramic mug with handwritten card.", "gifts", "gifts", 260, 399, "2-Piece Set"],
  ["Creative STEM Builder Kit", "120-piece interlocking blocks for ages 6+.", "toys", "toys", 410, 599, "120 pcs"],
] as const;

export async function ensureSeeded(db: D1Database): Promise<void> {
  if (!seededPromise) {
    seededPromise = runInitAndSeed(db).catch((err) => {
      seededPromise = null;
      throw err;
    });
  }
  return seededPromise;
}

async function runInitAndSeed(db: D1Database): Promise<void> {
  await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));

  const existing = await db.prepare("SELECT COUNT(*) as cnt FROM categories").first<{ cnt: number }>();
  if (existing && existing.cnt > 0) return;

  await db.batch(
    CATEGORIES_SEED.map(([slug, name, description]) =>
      db.prepare("INSERT OR IGNORE INTO categories (slug, name, description) VALUES (?, ?, ?)").bind(slug, name, description)
    )
  );

  const [adminHash, custHash, partnerHash] = await Promise.all([
    hashPassword("Admin@123"),
    hashPassword("Customer@123"),
    hashPassword("Partner@123"),
  ]);

  const insertUser = async (
    name: string,
    email: string,
    phone: string,
    passwordHash: string,
    role: string,
    partner: string | null = null
  ) => {
    const res = await db
      .prepare(
        `INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active, internal_partner_name)
         VALUES (?, ?, ?, ?, ?, 1, 1, ?)`
      )
      .bind(name, email, phone, passwordHash, role, partner)
      .run();
    return Number(res.meta.last_row_id);
  };

  const adminId = await insertUser("BuyMeCart Admin", "admin@buymecart.com", "8953241907", adminHash, "admin", "BuyMeCart HQ");
  const customerId = await insertUser("Aarav Sharma", "customer@buymecart.com", "9876543210", custHash, "customer", null);
  const distMadanlal = await insertUser("Madanlal Partner", "sweets@partner.buymecart.com", "9811100011", partnerHash, "distributor", "Madanlal Sweets");
  const distChawla = await insertUser("Chawla Partner", "pickles@partner.buymecart.com", "9811100022", partnerHash, "distributor", "Chawla Pickles");
  const distGifts = await insertUser("Gift & Toy Partner", "gifts@partner.buymecart.com", "9811100033", partnerHash, "distributor", "Curated Gifts & Toys");

  const distMap: Record<string, number> = {
    madanlal: distMadanlal,
    chawla: distChawla,
    gifts: distGifts,
    toys: distGifts,
  };

  const productIds: number[] = [];
  for (let i = 0; i < PRODUCTS_SEED.length; i++) {
    const [name, desc, cat, key, baseCost, price, unit] = PRODUCTS_SEED[i];
    const mediaUrl = `/api/media/product-${i + 1}.svg?title=${encodeURIComponent(name)}&cat=${encodeURIComponent(cat)}&price=${encodeURIComponent(`₹${price}`)}`;
    const res = await db
      .prepare(
        `INSERT INTO products (
          name, description, category_slug, distributor_id, base_cost, selling_price,
          unit_label, stock_qty, raw_image_url, promo_image_url, promo_gif_url,
          selected_media_type, is_approved, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 40, ?, ?, ?, 'promo_image', 1, 1)`
      )
      .bind(name, desc, cat, distMap[key], baseCost, price, unit, mediaUrl, mediaUrl, mediaUrl)
      .run();
    productIds.push(Number(res.meta.last_row_id));
  }

  const orderTotal = 449 + 229;
  const orderRes = await db
    .prepare(
      `INSERT INTO orders (customer_id, total_amount, payment_method, payment_status, order_status, shipping_address, gift_note)
       VALUES (?, ?, 'ONLINE', 'PAID', 'DELIVERED', 'Golghar Main Road, Gorakhpur, UP 273001', 'Happy Diwali!')`
    )
    .bind(customerId, orderTotal)
    .run();
  const orderId = Number(orderRes.meta.last_row_id);

  await db.batch([
    db
      .prepare(
        `INSERT INTO order_items (order_id, product_id, distributor_id, product_name, category_slug, unit_label, quantity, unit_price, base_cost, fulfillment_status)
         VALUES (?, ?, ?, 'Kaju Katli Royale', 'sweets-snacks', '500g', 1, 449, 320, 'DISPATCHED')`
      )
      .bind(orderId, productIds[0], distMadanlal),
    db
      .prepare(
        `INSERT INTO order_items (order_id, product_id, distributor_id, product_name, category_slug, unit_label, quantity, unit_price, base_cost, fulfillment_status)
         VALUES (?, ?, ?, 'Punjabi Mango Achar', 'pickles', '500g Jar', 1, 229, 150, 'DISPATCHED')`
      )
      .bind(orderId, productIds[3], distChawla),
    db
      .prepare(
        `INSERT INTO reviews (product_id, user_id, user_name, rating, comment)
         VALUES (?, ?, 'Aarav Sharma', 5, 'Super fresh Kaju Katli and fast BuyMeCart packaging!')`
      )
      .bind(productIds[0], customerId),
    db
      .prepare(
        `INSERT INTO offers (title, subtitle, badge_text, discount_percent, category_slug, created_by_id, is_active)
         VALUES ('Festive Mithai & Hamper Bonanza', 'Fresh sweets, homemade pickles & curated gifts', 'FESTIVE 15% OFF', 15, 'all', ?, 1)`
      )
      .bind(adminId),
  ]);
}

export function renderProductSvg(title: string, category: string, priceLabel: string): string {
  const palettes: Record<string, [string, string, string]> = {
    "sweets-snacks": ["#fff7ed", "#ea580c", "#9a3412"],
    pickles: ["#ecfdf5", "#059669", "#065f46"],
    gifts: ["#fdf2f8", "#db2777", "#831843"],
    toys: ["#eff6ff", "#2563eb", "#1e3a8a"],
  };
  const [bg, accent, dark] = palettes[category] || ["#f8fafc", "#1e3a8a", "#0f172a"];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const safeTitle = esc(title.slice(0, 34));
  const safeCat = esc(category.replace("-", " & ").toUpperCase());
  const safePrice = esc(priceLabel);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="100%" stop-color="#ffffff"/>
    </linearGradient>
  </defs>
  <rect width="600" height="450" rx="28" fill="url(#g)"/>
  <circle cx="520" cy="70" r="95" fill="${accent}" opacity="0.12"/>
  <circle cx="80" cy="390" r="110" fill="${accent}" opacity="0.1"/>
  <rect x="36" y="34" width="180" height="34" rx="17" fill="${accent}"/>
  <text x="126" y="56" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="#ffffff">${safeCat}</text>
  <text x="300" y="210" text-anchor="middle" font-family="system-ui,sans-serif" font-size="30" font-weight="800" fill="${dark}">${safeTitle}</text>
  <text x="300" y="252" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" font-weight="600" fill="${accent}">BuyMeCart Assured Quality</text>
  <rect x="215" y="295" width="170" height="48" rx="24" fill="${dark}"/>
  <text x="300" y="326" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="800" fill="#ffffff">${safePrice}</text>
</svg>`;
}
