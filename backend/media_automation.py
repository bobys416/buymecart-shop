import io
import uuid
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps
from database import UPLOADS_DIR


CATEGORY_THEMES = {
    "sweets-snacks": ((255, 244, 230), (234, 88, 12), "SWEETS & SNACKS"),
    "pickles": ((236, 253, 245), (5, 150, 105), "HOMEMADE PICKLES"),
    "gifts": ((253, 242, 248), (219, 39, 119), "CURATED GIFTS"),
    "toys": ((239, 246, 255), (37, 99, 235), "KIDS & TOYS"),
}


def _load_font(size: int, bold: bool = False):
    candidates = [
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _render_promo_frame(
    product_img: Image.Image,
    title: str,
    category_slug: str,
    price_label: str,
    zoom: float = 1.0,
    highlight_phase: int = 0,
) -> Image.Image:
    bg_rgb, accent_rgb, cat_label = CATEGORY_THEMES.get(
        category_slug, ((248, 250, 252), (79, 70, 229), "BUYMECART")
    )
    W, H = 640, 640
    canvas = Image.new("RGB", (W, H), bg_rgb)
    draw = ImageDraw.Draw(canvas)

    # Subtle decorative corner circles
    soft_accent = tuple(min(255, int(c * 0.18 + bg_rgb[i] * 0.82)) for i, c in enumerate(accent_rgb))
    draw.ellipse((-90, -90, 260, 260), fill=soft_accent)
    draw.ellipse((410, 410, 740, 740), fill=soft_accent)

    # Studio card frame
    draw.rounded_rectangle((28, 28, W - 28, H - 28), radius=32, fill=(255, 255, 255), outline=accent_rgb, width=4)

    # Top BuyMeCart brand pill
    font_sm = _load_font(18, bold=True)
    font_lg = _load_font(28, bold=True)
    font_price = _load_font(26, bold=True)

    draw.rounded_rectangle((52, 48, 235, 86), radius=19, fill=accent_rgb)
    draw.text((70, 56), "BUYMECART", fill=(255, 255, 255), font=font_sm)

    # Category pill
    draw.rounded_rectangle((W - 265, 48, W - 52, 86), radius=19, fill=bg_rgb, outline=accent_rgb, width=2)
    draw.text((W - 248, 56), cat_label[:16], fill=accent_rgb, font=font_sm)

    # Centered enhanced product photo with zoom
    box_size = int(340 * zoom)
    fitted = ImageOps.fit(product_img.convert("RGB"), (box_size, box_size), method=Image.Resampling.LANCZOS)
    # Rounded mask
    mask = Image.new("L", (box_size, box_size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, box_size, box_size), radius=24, fill=255)

    px = (W - box_size) // 2
    py = 110 + (340 - box_size) // 2

    # Soft drop shadow
    shadow = Image.new("RGBA", (box_size + 16, box_size + 16), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((8, 10, box_size + 8, box_size + 10), radius=24, fill=(15, 23, 42, 40))
    shadow = shadow.filter(ImageFilter.GaussianBlur(6))
    canvas_rgba = canvas.convert("RGBA")
    canvas_rgba.paste(shadow, (px - 8, py - 4), shadow)
    canvas_rgba.paste(fitted, (px, py), mask)
    canvas = canvas_rgba.convert("RGB")
    draw = ImageDraw.Draw(canvas)

    # Bottom promo bar
    bar_color = accent_rgb if highlight_phase % 2 == 0 else (15, 23, 42)
    draw.rounded_rectangle((52, 486, W - 52, 584), radius=22, fill=bar_color)
    clean_title = (title[:24] + "...") if len(title) > 27 else title
    draw.text((74, 504), clean_title, fill=(255, 255, 255), font=font_lg)
    draw.text((74, 542), "100% BuyMeCart Verified Quality", fill=(226, 232, 240), font=font_sm)

    # Price badge
    draw.rounded_rectangle((W - 210, 504, W - 72, 566), radius=16, fill=(255, 255, 255))
    draw.text((W - 190, 520), price_label, fill=bar_color, font=font_price)

    return canvas


def process_product_media(
    raw_bytes: bytes,
    title: str = "BuyMeCart Special",
    category_slug: str = "sweets-snacks",
    price_label: str = "₹249",
) -> dict[str, str]:
    uid = uuid.uuid4().hex[:12]
    img = Image.open(io.BytesIO(raw_bytes))
    img = ImageOps.exif_transpose(img).convert("RGB")

    # Save raw image
    raw_filename = f"raw_{uid}.png"
    img.save(UPLOADS_DIR / raw_filename, format="PNG")

    # Studio enhance (contrast + sharpness + color)
    enhanced = ImageEnhance.Contrast(img).enhance(1.12)
    enhanced = ImageEnhance.Color(enhanced).enhance(1.14)
    enhanced = ImageEnhance.Sharpness(enhanced).enhance(1.2)

    # 1) Promo Artifact Image
    promo_img = _render_promo_frame(enhanced, title, category_slug, price_label, zoom=1.0, highlight_phase=0)
    promo_filename = f"promo_{uid}.png"
    promo_img.save(UPLOADS_DIR / promo_filename, format="PNG")

    # 2) Animated Promo GIF (smooth zoom pulse + promo bar pulse)
    zooms = [0.95, 0.98, 1.01, 1.04, 1.01, 0.98]
    frames = [
        _render_promo_frame(enhanced, title, category_slug, price_label, zoom=z, highlight_phase=idx // 3)
        for idx, z in enumerate(zooms)
    ]
    gif_filename = f"promo_{uid}.gif"
    frames[0].save(
        UPLOADS_DIR / gif_filename,
        save_all=True,
        append_images=frames[1:],
        duration=240,
        loop=0,
        optimize=True,
    )

    return {
        "raw_image_url": f"/uploads/{raw_filename}",
        "promo_image_url": f"/uploads/{promo_filename}",
        "promo_gif_url": f"/uploads/{gif_filename}",
    }


def generate_placeholder_raw_bytes(label: str, bg_color: tuple[int, int, int], accent: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (512, 512), bg_color)
    draw = ImageDraw.Draw(img)
    draw.ellipse((96, 96, 416, 416), fill=accent)
    draw.ellipse((136, 136, 376, 376), fill=(255, 255, 255))
    font = _load_font(28, bold=True)
    short = label[:14]
    draw.text((160, 236), short, fill=accent, font=font)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()
