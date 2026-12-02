import sqlite3
from media_automation import generate_placeholder_raw_bytes, process_product_media
from security import hash_password

CATEGORIES_SEED = [
    ("sweets-snacks", "Sweets & Snacks", "Fresh mithai, crispy namkeen, and hot evening snacks"),
    ("pickles", "Pickles & Condiments", "Traditional homemade achar, murabba, and chutneys"),
    ("gifts", "Gifts", "Curated festive hampers, greeting cards, and keepsakes"),
    ("toys", "Toys", "Educational STEM kits, plush toys, and family games"),
]

PRODUCTS_SEED = [
    ("Kaju Katli Royale", "Pure cashew fudge crafted with silver leaf.", "sweets-snacks", "madanlal", 320, 449, "500g", (255, 237, 213), (234, 88, 12)),
    ("Desi Ghee Samosa Pack", "Crispy golden samosas with tangy tamarind chutney.", "sweets-snacks", "madanlal", 55, 89, "4 pcs", (254, 243, 199), (217, 119, 6)),
    ("Special Bikaneri Bhujia", "Crunchy spiced moth-bean namkeen.", "sweets-snacks", "madanlal", 110, 159, "400g", (255, 247, 237), (194, 65, 12)),
    ("Punjabi Mango Achar", "Sun-cured raw mango pickle in cold-pressed mustard oil.", "pickles", "chawla", 150, 229, "500g Jar", (220, 252, 231), (5, 150, 105)),
    ("Sweet & Tangy Amla Murabba", "Whole spiced Indian gooseberry preserve.", "pickles", "chawla", 175, 259, "500g Jar", (209, 250, 229), (4, 120, 87)),
    ("Festive Celebration Hamper", "Premium gift box with ribbon wrap and custom card.", "gifts", "gifts", 480, 749, "Gift Box", (252, 231, 243), (219, 39, 119)),
    ("Handcrafted Greeting & Mug Set", "Personalized ceramic mug with handwritten card.", "gifts", "gifts", 260, 399, "2-Piece Set", (253, 242, 248), (190, 24, 93)),
    ("Creative STEM Builder Kit", "120-piece interlocking blocks for ages 6+.", "toys", "toys", 410, 599, "120 pcs", (219, 234, 254), (37, 99, 235)),
]


def seed_database(conn: sqlite3.Connection):
    count = conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
    if count > 0:
        return

    conn.executemany(
        "INSERT INTO categories (slug, name, description) VALUES (?, ?, ?)",
        CATEGORIES_SEED,
    )

    def insert_user(name, email, phone, pwd, role, partner=None):
        cur = conn.execute(
            """
            INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active, internal_partner_name)
            VALUES (?, ?, ?, ?, ?, 1, 1, ?)
            """,
            (name, email, phone, hash_password(pwd), role, partner),
        )
        return cur.lastrowid

    insert_user("BuyMeCart Admin", "admin@buymecart.com", "9999900001", "Admin@123", "admin", "BuyMeCart HQ")
    customer_id = insert_user("Aarav Sharma", "customer@buymecart.com", "9876543210", "Customer@123", "customer")
    dist_madanlal = insert_user("Madanlal Partner", "sweets@partner.buymecart.com", "9811100011", "Partner@123", "distributor", "Madanlal Sweets")
    dist_chawla = insert_user("Chawla Partner", "pickles@partner.buymecart.com", "9811100022", "Partner@123", "distributor", "Chawla Pickles")
    dist_gifts = insert_user("Gift & Toy Partner", "gifts@partner.buymecart.com", "9811100033", "Partner@123", "distributor", "Curated Gifts & Toys")

    dist_map = {
        "madanlal": dist_madanlal,
        "chawla": dist_chawla,
        "gifts": dist_gifts,
        "toys": dist_gifts,
    }

    seeded_products = []
    for name, desc, cat_slug, key, base_cost, price, unit, bg, acc in PRODUCTS_SEED:
        raw_bytes = generate_placeholder_raw_bytes(name, bg, acc)
        media = process_product_media(raw_bytes, title=name, category_slug=cat_slug, price_label=f"₹{int(price)}")
        cur = conn.execute(
            """
            INSERT INTO products (
                name, description, category_slug, distributor_id, base_cost, selling_price,
                unit_label, stock_qty, raw_image_url, promo_image_url, promo_gif_url,
                selected_media_type, is_approved, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 40, ?, ?, ?, 'promo_image', 1, 1)
            """,
            (
                name,
                desc,
                cat_slug,
                dist_map[key],
                base_cost,
                price,
                unit,
                media["raw_image_url"],
                media["promo_image_url"],
                media["promo_gif_url"],
            ),
        )
        seeded_products.append((cur.lastrowid, name, cat_slug, unit, price, base_cost, dist_map[key]))

    p0 = seeded_products[0]
    p3 = seeded_products[3]
    order_cur = conn.execute(
        """
        INSERT INTO orders (customer_id, total_amount, payment_method, payment_status, order_status, shipping_address, gift_note)
        VALUES (?, ?, 'ONLINE', 'PAID', 'DELIVERED', '42 MG Road, Sector 14, Gurugram', 'Happy Diwali!')
        """,
        (customer_id, p0[4] + p3[4]),
    )
    order_id = order_cur.lastrowid
    for p in (p0, p3):
        conn.execute(
            """
            INSERT INTO order_items (
                order_id, product_id, distributor_id, product_name, category_slug,
                unit_label, quantity, unit_price, base_cost, fulfillment_status
            ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, 'DISPATCHED')
            """,
            (order_id, p[0], p[6], p[1], p[2], p[3], p[4], p[5]),
        )

    conn.execute(
        "INSERT INTO payouts (distributor_id, amount, status, reference_note) VALUES (?, 320.0, 'PAID', 'Initial settlement #BMC-001')",
        (dist_madanlal,),
    )
    conn.commit()
