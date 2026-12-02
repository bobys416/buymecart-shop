from database import get_connection
from media_automation import generate_placeholder_raw_bytes, process_product_media

MODANWAL_ITEMS = [
    ("Dry Fruit Sugar Free Bite (Kiwi Longe)", "Sugar-free dry fruit & kiwi bite.", "sweets-snacks", 720, 950, "1 kg", (236, 253, 245), (21, 128, 61)),
    ("Orange Longe", "Zesty orange-infused dry fruit sweet.", "sweets-snacks", 680, 899, "1 kg", (255, 237, 213), (234, 88, 12)),
    ("Cranberry Longe", "Rich cranberry & nut festive sweet.", "sweets-snacks", 700, 920, "1 kg", (253, 242, 248), (190, 24, 93)),
    ("Besan Laddo", "Classic roasted gram flour laddo in pure ghee.", "sweets-snacks", 420, 560, "1 kg", (254, 243, 199), (217, 119, 6)),
    ("Besan Papdi", "Flaky, melt-in-mouth besan papdi topped with nuts.", "sweets-snacks", 440, 580, "1 kg", (254, 249, 195), (202, 138, 4)),
    ("Besan Patisa", "Traditional layered besan patisa.", "sweets-snacks", 450, 599, "1 kg", (255, 247, 237), (194, 65, 12)),
    ("Kaju Katli (1 kg Pack)", "Signature diamond-cut cashew fudge.", "sweets-snacks", 780, 999, "1 kg", (248, 250, 252), (100, 116, 139)),
    ("Kaju Patisa", "Rich cashew-infused layered patisa.", "sweets-snacks", 760, 975, "1 kg", (255, 247, 237), (180, 83, 9)),
    ("Kaju Mix Sweet", "Assorted premium cashew mithai platter.", "sweets-snacks", 820, 1099, "1 kg", (254, 242, 242), (185, 28, 28)),
    ("Punjabi Burfi", "Creamy slow-cooked khoya burfi with pistachios.", "sweets-snacks", 520, 699, "1 kg", (254, 252, 232), (161, 98, 7)),
    ("Peda", "Traditional soft milk peda.", "sweets-snacks", 480, 640, "1 kg", (254, 249, 195), (180, 83, 9)),
    ("Dry Khoya Mix", "Assorted dry khoya festive sweets.", "sweets-snacks", 540, 720, "1 kg", (255, 244, 230), (217, 119, 6)),
    ("Dry Fruit Laddu", "Power-packed roasted nut & seed laddu.", "sweets-snacks", 790, 1050, "1 kg", (254, 243, 199), (146, 64, 14)),
    ("Khajur Laddu", "Naturally sweetened date & dry fruit laddu.", "sweets-snacks", 690, 899, "1 kg", (245, 245, 244), (120, 53, 15)),
    ("Gond Laddu", "Traditional edible-gum & almond winter laddu.", "sweets-snacks", 620, 820, "1 kg", (255, 247, 237), (154, 52, 18)),
    ("Mewa Bites", "Individually wrapped premium mewa bites.", "sweets-snacks", 750, 990, "1 kg", (254, 249, 195), (202, 138, 4)),
    ("Choco Bites", "Chocolate-coated nut & dry fruit bites.", "sweets-snacks", 760, 999, "1 kg", (245, 245, 244), (87, 83, 78)),
    ("Mango Delight (Kaccha & Pakka Aam)", "Dual-flavor raw & ripe mango sweet bites.", "sweets-snacks", 710, 940, "1 kg", (236, 253, 245), (234, 88, 12)),
    ("Pyramid Baklava", "Crispy phyllo pastry layered with pistachio & honey.", "sweets-snacks", 950, 1299, "1 kg", (255, 244, 230), (180, 83, 9)),
    ("Shell Baklava", "Shell-shaped artisanal nut baklava.", "sweets-snacks", 960, 1320, "1 kg", (254, 243, 199), (194, 65, 12)),
    ("Nest Baklava", "Bird-nest pastry filled with roasted nuts.", "sweets-snacks", 980, 1350, "1 kg", (255, 247, 237), (146, 64, 14)),
    ("Milk Cake", "Caramelized granular milk cake.", "sweets-snacks", 500, 660, "1 kg", (254, 243, 199), (180, 83, 9)),
    ("Doda Barfi", "Rich sprouted-wheat fudge with almonds.", "sweets-snacks", 510, 675, "1 kg", (245, 245, 244), (120, 53, 15)),
    ("Karachi Halwa", "Glossy, chewy cornflour halwa with cashews.", "sweets-snacks", 460, 610, "1 kg", (253, 242, 248), (219, 39, 119)),
    ("Bada Dana Laddo", "Classic large-pearl boondi festive laddo.", "sweets-snacks", 400, 540, "1 kg", (254, 249, 195), (234, 88, 12)),
    ("Motichoor Laddo", "Fine-pearl boondi laddo in desi ghee.", "sweets-snacks", 440, 590, "1 kg", (255, 237, 213), (249, 115, 22)),
    ("Festive Gift Box GB-01", "Curated festive maroon & gold celebration sweet box.", "gifts", 650, 899, "Gift Box", (253, 242, 248), (159, 18, 57)),
    ("Festive Gift Box GB-02", "Cream & ribbon signature festive gift box.", "gifts", 720, 999, "Gift Box", (254, 249, 195), (180, 83, 9)),
    ("Festive Gift Box GB-03", "Octagonal royal festive assortment box.", "gifts", 850, 1199, "Gift Box", (250, 245, 255), (107, 33, 168)),
]


def main():
    conn = get_connection()
    try:
        dist = conn.execute(
            "SELECT id FROM users WHERE email = ?", ("sweets@partner.buymecart.com",)
        ).fetchone()
        if not dist:
            raise RuntimeError("Sweets distributor account not found")
        dist_id = dist["id"]

        # Update internal partner label to Modanwal Misthan (strictly hidden from customer API)
        conn.execute(
            "UPDATE users SET internal_partner_name = ? WHERE id = ?",
            ("Modanwal Misthan (Internal)", dist_id),
        )

        inserted = 0
        for name, desc, cat_slug, base_cost, price, unit, bg, acc in MODANWAL_ITEMS:
            exists = conn.execute("SELECT id FROM products WHERE name = ?", (name,)).fetchone()
            if exists:
                continue
            raw_bytes = generate_placeholder_raw_bytes(name, bg, acc)
            media = process_product_media(
                raw_bytes, title=name, category_slug=cat_slug, price_label=f"₹{int(price)}"
            )
            conn.execute(
                """
                INSERT INTO products (
                    name, description, category_slug, distributor_id, base_cost, selling_price,
                    unit_label, stock_qty, raw_image_url, promo_image_url, promo_gif_url,
                    selected_media_type, is_approved, is_active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 35, ?, ?, ?, 'promo_image', 1, 1)
                """,
                (
                    name,
                    desc,
                    cat_slug,
                    dist_id,
                    base_cost,
                    price,
                    unit,
                    media["raw_image_url"],
                    media["promo_image_url"],
                    media["promo_gif_url"],
                ),
            )
            inserted += 1

        conn.commit()
        total = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
        print(f"IMPORTED={inserted} TOTAL_PRODUCTS={total}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
