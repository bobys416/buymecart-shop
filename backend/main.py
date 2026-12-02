import io
import secrets
import sqlite3
from typing import Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
import openpyxl
from pydantic import BaseModel, EmailStr, Field

from database import UPLOADS_DIR, get_connection, get_db, init_db
from media_automation import process_product_media
from notifications import dispatch_order_alerts
from security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_admin,
    require_distributor,
    require_verified_user,
    verify_password,
)
from seed import seed_database

init_db()
with get_connection() as _conn:
    seed_database(_conn)
    if _conn.execute("SELECT COUNT(*) FROM reviews").fetchone()[0] == 0:
        cust = _conn.execute("SELECT id, name FROM users WHERE role = 'customer' LIMIT 1").fetchone()
        if cust:
            prods = _conn.execute("SELECT id, name FROM products LIMIT 10").fetchall()
            sample_comments = [
                (5, "Super fresh and authentic taste! Packaging was neat."),
                (5, "Loved the quality, delivered fast under BuyMeCart."),
                (4, "Great value and taste, family enjoyed it."),
            ]
            for idx, p in enumerate(prods):
                r, c = sample_comments[idx % len(sample_comments)]
                _conn.execute(
                    "INSERT INTO reviews (product_id, user_id, user_name, rating, comment) VALUES (?, ?, ?, ?, ?)",
                    (p["id"], cust["id"], cust["name"], r, c),
                )
            _conn.commit()

app = FastAPI(title="BuyMeCart Secure API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "capacitor://localhost", "http://localhost"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


# ─── Schemas ──────────────────────────────────────────────────────────────────
class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    password: str = Field(min_length=6, max_length=128)
    role: Literal["customer", "distributor"] = "customer"
    internal_partner_name: str | None = Field(default=None, max_length=120)


class VerifyRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=4, max_length=12)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class OrderItemInput(BaseModel):
    product_id: int
    quantity: int = Field(ge=1, le=50)


class CreateOrderRequest(BaseModel):
    items: list[OrderItemInput] = Field(min_length=1)
    payment_method: Literal["ONLINE", "COD"]
    shipping_address: str = Field(min_length=5, max_length=400)
    gift_note: str | None = Field(default=None, max_length=300)


class CreateProductRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default="", max_length=600)
    category_slug: Literal["sweets-snacks", "pickles", "gifts", "toys"]
    base_cost: float = Field(gt=0)
    unit_label: str = Field(min_length=1, max_length=60)
    stock_qty: int = Field(ge=0, default=25)
    raw_image_url: str
    promo_image_url: str
    promo_gif_url: str
    selected_media_type: Literal["promo_image", "promo_gif", "raw"] = "promo_image"


class AdminUpdateProductRequest(BaseModel):
    name: str | None = None
    category_slug: Literal["sweets-snacks", "pickles", "gifts", "toys"] | None = None
    base_cost: float | None = Field(default=None, gt=0)
    selling_price: float | None = Field(default=None, gt=0)
    unit_label: str | None = None
    stock_qty: int | None = Field(default=None, ge=0)
    raw_image_url: str | None = None
    promo_image_url: str | None = None
    promo_gif_url: str | None = None
    is_approved: bool | None = None
    is_active: bool | None = None


class AdminCreateDistributorRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = None
    password: str = Field(min_length=6, max_length=128)
    internal_partner_name: str = Field(min_length=2, max_length=120)


class AdminPayoutRequest(BaseModel):
    distributor_id: int
    amount: float = Field(gt=0)
    reference_note: str | None = Field(default="BuyMeCart Payout", max_length=200)


class ReviewRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=3, max_length=500)


class OfferRequest(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    subtitle: str | None = Field(default="", max_length=240)
    badge_text: str = Field(default="FESTIVE OFFER", max_length=40)
    discount_percent: int = Field(ge=1, le=90, default=15)
    category_slug: str = Field(default="all")


class OrderStatusRequest(BaseModel):
    order_status: Literal["PLACED", "PACKED", "DISPATCHED", "DELIVERED", "CANCELLED"]


class UserRatingRequest(BaseModel):
    target_user_id: int
    order_id: int | None = None
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=300)


class ResendOtpRequest(BaseModel):
    email: EmailStr


class SettingsPayload(BaseModel):
    settings: dict[str, str]


def _user_dict(u: dict) -> dict:
    return {
        "id": u["id"],
        "name": u["name"],
        "email": u["email"],
        "phone": u["phone"],
        "role": u["role"],
        "is_verified": bool(u["is_verified"]),
        "is_active": bool(u["is_active"]),
    }


def _storefront_product_dict(p: sqlite3.Row, db: sqlite3.Connection | None = None) -> dict:
    """Strictly strips distributor_id, partner names, and base_cost for customer UI."""
    media_type = p["selected_media_type"]
    display_image = (
        p["promo_gif_url"]
        if media_type == "promo_gif" and p["promo_gif_url"]
        else (p["promo_image_url"] if media_type == "promo_image" and p["promo_image_url"] else p["raw_image_url"])
    )
    avg_rating = 4.7
    review_count = 0
    if db is not None:
        stats = db.execute(
            "SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM reviews WHERE product_id = ?",
            (p["id"],),
        ).fetchone()
        if stats and stats["cnt"] > 0:
            avg_rating = round(float(stats["avg_r"]), 1)
            review_count = int(stats["cnt"])
    return {
        "id": p["id"],
        "name": p["name"],
        "description": p["description"],
        "category_slug": p["category_slug"],
        "selling_price": p["selling_price"],
        "unit_label": p["unit_label"],
        "stock_qty": p["stock_qty"],
        "display_image_url": display_image,
        "promo_image_url": p["promo_image_url"],
        "promo_gif_url": p["promo_gif_url"],
        "avg_rating": avg_rating,
        "review_count": review_count,
        "brand": "BuyMeCart",
    }


# ─── Auth Routes ──────────────────────────────────────────────────────────────
@app.get("/api/health")
def health():
    return {"status": "ok", "brand": "BuyMeCart"}


@app.post("/api/auth/register")
def register(payload: RegisterRequest, db: sqlite3.Connection = Depends(get_db)):
    existing = db.execute("SELECT id FROM users WHERE email = ?", (payload.email.lower(),)).fetchone()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered. Please login.")

    code = f"{secrets.randbelow(900000) + 100000}"
    cur = db.execute(
        """
        INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active, verification_code, internal_partner_name)
        VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)
        """,
        (
            payload.name.strip(),
            payload.email.lower(),
            payload.phone,
            hash_password(payload.password),
            payload.role,
            code,
            payload.internal_partner_name if payload.role == "distributor" else None,
        ),
    )
    db.commit()
    user = dict(db.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone())
    return {
        "message": "Registered! Verify your account with the verification code.",
        "verification_code_demo": code,
        "user": _user_dict(user),
    }


@app.post("/api/auth/verify")
def verify_account(payload: VerifyRequest, db: sqlite3.Connection = Depends(get_db)):
    row = db.execute("SELECT * FROM users WHERE email = ?", (payload.email.lower(),)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Account not found")
    user = dict(row)
    if user["is_verified"]:
        token = create_access_token(user["id"], user["role"])
        return {"access_token": token, "user": _user_dict(user)}
    if user["verification_code"] != payload.code.strip():
        raise HTTPException(status_code=400, detail="Invalid verification code")

    db.execute("UPDATE users SET is_verified = 1, verification_code = NULL WHERE id = ?", (user["id"],))
    db.commit()
    user["is_verified"] = 1
    token = create_access_token(user["id"], user["role"])
    return {"access_token": token, "user": _user_dict(user)}


@app.post("/api/auth/resend-otp")
def resend_otp(payload: ResendOtpRequest, db: sqlite3.Connection = Depends(get_db)):
    row = db.execute("SELECT * FROM users WHERE email = ?", (payload.email.lower(),)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Account not found")
    code = f"{secrets.randbelow(900000) + 100000}"
    db.execute("UPDATE users SET verification_code = ? WHERE id = ?", (code, row["id"]))
    db.commit()
    return {"message": "OTP resent", "verification_code_demo": code}


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: sqlite3.Connection = Depends(get_db)):
    row = db.execute("SELECT * FROM users WHERE email = ?", (payload.email.lower(),)).fetchone()
    if not row or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    user = dict(row)
    if not user["is_active"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")
    if not user["is_verified"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account not verified. Demo code: {user['verification_code']}",
        )
    token = create_access_token(user["id"], user["role"])
    return {"access_token": token, "user": _user_dict(user)}


@app.get("/api/auth/me")
def me(user: dict = Depends(get_current_user)):
    return {"user": _user_dict(user)}


# ─── Public BuyMeCart Storefront ──────────────────────────────────────────────
@app.get("/api/storefront/categories")
def get_categories(db: sqlite3.Connection = Depends(get_db)):
    cats = db.execute("SELECT slug, name, description FROM categories").fetchall()
    return [dict(c) for c in cats]


@app.get("/api/storefront/offers")
def get_storefront_offers(db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT id, title, subtitle, badge_text, discount_percent, category_slug FROM offers WHERE is_active = 1 ORDER BY id DESC LIMIT 6"
    ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/offers")
def create_offer(
    payload: OfferRequest,
    user: dict = Depends(require_distributor),
    db: sqlite3.Connection = Depends(get_db),
):
    cur = db.execute(
        """
        INSERT INTO offers (title, subtitle, badge_text, discount_percent, category_slug, created_by_id, is_active)
        VALUES (?, ?, ?, ?, ?, ?, 1)
        """,
        (payload.title.strip(), payload.subtitle, payload.badge_text.strip(), payload.discount_percent, payload.category_slug, user["id"]),
    )
    db.commit()
    return {"id": cur.lastrowid, "title": payload.title.strip(), "is_active": True}


@app.delete("/api/offers/{offer_id}")
def delete_offer(
    offer_id: int,
    user: dict = Depends(require_distributor),
    db: sqlite3.Connection = Depends(get_db),
):
    if user["role"] == "admin":
        db.execute("DELETE FROM offers WHERE id = ?", (offer_id,))
    else:
        db.execute("DELETE FROM offers WHERE id = ? AND created_by_id = ?", (offer_id, user["id"]))
    db.commit()
    return {"deleted": True}


@app.get("/api/storefront/products")
def get_storefront_products(category: str | None = None, q: str | None = None, db: sqlite3.Connection = Depends(get_db)):
    sql = "SELECT * FROM products WHERE is_approved = 1 AND is_active = 1"
    params: list = []
    if category and category != "all":
        sql += " AND category_slug = ?"
        params.append(category)
    if q:
        sql += " AND LOWER(name) LIKE ?"
        params.append(f"%{q.strip().lower()}%")
    sql += " ORDER BY id DESC"
    rows = db.execute(sql, params).fetchall()
    return [_storefront_product_dict(p, db) for p in rows]


@app.get("/api/storefront/products/{product_id}/reviews")
def get_product_reviews(product_id: int, db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT id, user_name, rating, comment, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC",
        (product_id,),
    ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/storefront/products/{product_id}/reviews")
def post_product_review(
    product_id: int,
    payload: ReviewRequest,
    user: dict = Depends(require_verified_user),
    db: sqlite3.Connection = Depends(get_db),
):
    prod = db.execute("SELECT id FROM products WHERE id = ? AND is_approved = 1", (product_id,)).fetchone()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    cur = db.execute(
        "INSERT INTO reviews (product_id, user_id, user_name, rating, comment) VALUES (?, ?, ?, ?, ?)",
        (product_id, user["id"], user["name"], payload.rating, payload.comment.strip()),
    )
    db.commit()
    return {"id": cur.lastrowid, "user_name": user["name"], "rating": payload.rating, "comment": payload.comment.strip()}


# ─── Customer Orders & History ────────────────────────────────────────────────
@app.post("/api/orders")
def create_order(
    payload: CreateOrderRequest,
    customer: dict = Depends(require_verified_user),
    db: sqlite3.Connection = Depends(get_db),
):
    total = 0.0
    resolved_items = []

    for item in payload.items:
        prod = db.execute(
            "SELECT * FROM products WHERE id = ? AND is_approved = 1 AND is_active = 1",
            (item.product_id,),
        ).fetchone()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product {item.product_id} unavailable")
        if prod["stock_qty"] < item.quantity:
            raise HTTPException(status_code=400, detail=f"Insufficient stock for {prod['name']}")
        db.execute("UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?", (item.quantity, prod["id"]))
        total += prod["selling_price"] * item.quantity
        resolved_items.append((prod, item.quantity))

    pay_status = "PAID" if payload.payment_method == "ONLINE" else "COD_PENDING"
    cur = db.execute(
        """
        INSERT INTO orders (customer_id, total_amount, payment_method, payment_status, order_status, shipping_address, gift_note)
        VALUES (?, ?, ?, ?, 'PLACED', ?, ?)
        """,
        (customer["id"], round(total, 2), payload.payment_method, pay_status, payload.shipping_address.strip(), payload.gift_note),
    )
    order_id = cur.lastrowid

    for prod, qty in resolved_items:
        db.execute(
            """
            INSERT INTO order_items (
                order_id, product_id, distributor_id, product_name, category_slug,
                unit_label, quantity, unit_price, base_cost, fulfillment_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
            """,
            (
                order_id,
                prod["id"],
                prod["distributor_id"],
                prod["name"],
                prod["category_slug"],
                prod["unit_label"],
                qty,
                prod["selling_price"],
                prod["base_cost"],
            ),
        )

    dist_items_map: dict[int, list[str]] = {}
    for prod, qty in resolved_items:
        dist_items_map.setdefault(prod["distributor_id"], []).append(f"{prod['name']} x{qty}")
    dispatch_order_alerts(db, order_id, round(total, 2), payload.payment_method, dist_items_map)

    db.commit()
    order = db.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
    return {
        "order_id": order["id"],
        "total_amount": order["total_amount"],
        "payment_method": order["payment_method"],
        "payment_status": order["payment_status"],
        "order_status": order["order_status"],
        "created_at": order["created_at"],
    }


@app.get("/api/orders/my")
def my_orders(customer: dict = Depends(require_verified_user), db: sqlite3.Connection = Depends(get_db)):
    orders = db.execute("SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC", (customer["id"],)).fetchall()
    result = []
    for o in orders:
        items = db.execute(
            "SELECT product_id, product_name, unit_label, quantity, unit_price FROM order_items WHERE order_id = ?",
            (o["id"],),
        ).fetchall()
        result.append(
            {
                "id": o["id"],
                "total_amount": o["total_amount"],
                "payment_method": o["payment_method"],
                "payment_status": o["payment_status"],
                "order_status": o["order_status"],
                "shipping_address": o["shipping_address"],
                "gift_note": o["gift_note"],
                "created_at": o["created_at"],
                "cancel_seconds_left": _cancel_seconds_left(o["created_at"], o["order_status"]),
                "items": [dict(it) for it in items],
            }
        )
    return result


def _cancel_seconds_left(created_at_str: str, order_status: str) -> int:
    if order_status not in ("PLACED", "PACKED"):
        return 0
    from datetime import datetime, timezone
    try:
        dt = datetime.strptime(created_at_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        elapsed = (datetime.now(timezone.utc) - dt).total_seconds()
        return max(0, int(900 - elapsed))
    except Exception:
        return 0


@app.post("/api/orders/{order_id}/cancel")
def cancel_my_order(
    order_id: int,
    customer: dict = Depends(require_verified_user),
    db: sqlite3.Connection = Depends(get_db),
):
    order = db.execute(
        "SELECT * FROM orders WHERE id = ? AND customer_id = ?",
        (order_id, customer["id"]),
    ).fetchone()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["order_status"] in ("DELIVERED", "CANCELLED"):
        raise HTTPException(status_code=400, detail=f"Cannot cancel order in {order['order_status']} state")
    if _cancel_seconds_left(order["created_at"], order["order_status"]) <= 0:
        raise HTTPException(status_code=400, detail="15-minute cancellation window has expired")
    items = db.execute("SELECT product_id, quantity FROM order_items WHERE order_id = ?", (order_id,)).fetchall()
    for it in items:
        db.execute("UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?", (it["quantity"], it["product_id"]))
    db.execute("UPDATE orders SET order_status = 'CANCELLED' WHERE id = ?", (order_id,))
    db.commit()
    return {"order_id": order_id, "order_status": "CANCELLED"}


@app.patch("/api/admin/orders/{order_id}/status")
def admin_update_order_status(
    order_id: int,
    payload: OrderStatusRequest,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    order = db.execute("SELECT id FROM orders WHERE id = ?", (order_id,)).fetchone()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    db.execute("UPDATE orders SET order_status = ? WHERE id = ?", (payload.order_status, order_id))
    if payload.order_status == "DELIVERED":
        db.execute("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", (order_id,))
    db.commit()
    return {"order_id": order_id, "order_status": payload.order_status}


@app.post("/api/ratings/user")
def rate_user_account(
    payload: UserRatingRequest,
    rater: dict = Depends(require_verified_user),
    db: sqlite3.Connection = Depends(get_db),
):
    target = db.execute("SELECT id, name, role FROM users WHERE id = ?", (payload.target_user_id,)).fetchone()
    if not target:
        raise HTTPException(status_code=404, detail="Target account not found")
    cur = db.execute(
        "INSERT INTO user_ratings (rater_id, target_user_id, order_id, rating, comment) VALUES (?, ?, ?, ?, ?)",
        (rater["id"], payload.target_user_id, payload.order_id, payload.rating, payload.comment.strip()),
    )
    db.commit()
    return {"id": cur.lastrowid, "target_user_id": payload.target_user_id, "rating": payload.rating}


@app.get("/api/ratings/user/{user_id}")
def get_user_ratings(user_id: int, db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT ur.*, u.name as rater_name FROM user_ratings ur JOIN users u ON ur.rater_id = u.id WHERE ur.target_user_id = ? ORDER BY ur.id DESC",
        (user_id,),
    ).fetchall()
    avg = db.execute("SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM user_ratings WHERE target_user_id = ?", (user_id,)).fetchone()
    return {
        "avg_rating": round(float(avg["avg_r"]), 1) if avg and avg["cnt"] > 0 else 5.0,
        "count": int(avg["cnt"] or 0),
        "reviews": [dict(r) for r in rows],
    }


@app.get("/api/admin/settings")
def get_admin_settings(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute("SELECT key, value FROM app_settings").fetchall()
    return {r["key"]: r["value"] for r in rows}


@app.post("/api/admin/settings")
def save_admin_settings(
    payload: SettingsPayload,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    for k, v in payload.settings.items():
        db.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)", (k, str(v)))
    db.commit()
    return {"saved": len(payload.settings)}


@app.get("/api/payments/gateway-info")
def payment_gateway_info(db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute("SELECT key, value FROM app_settings WHERE key LIKE 'pg_%'").fetchall()
    cfg = {r["key"]: r["value"] for r in rows}
    return {
        "provider": cfg.get("pg_provider", "Razorpay / UPI"),
        "mode": cfg.get("pg_mode", "TEST"),
        "upi_vpa": cfg.get("pg_upi_vpa", "buymecart@okicici"),
    }


# ─── Distributor Panel (Strictly Isolated) ────────────────────────────────────
@app.post("/api/distributor/upload-media")
async def distributor_upload_media(
    file: UploadFile = File(...),
    title: str = Form("BuyMeCart Special"),
    category_slug: str = Form("sweets-snacks"),
    price_label: str = Form("₹249"),
    distributor: dict = Depends(require_distributor),
):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only image files are allowed")
    raw_bytes = await file.read()
    if len(raw_bytes) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image size must be under 8MB")

    return process_product_media(raw_bytes, title=title, category_slug=category_slug, price_label=price_label)


@app.post("/api/distributor/products")
def distributor_create_product(
    payload: CreateProductRequest,
    distributor: dict = Depends(require_distributor),
    db: sqlite3.Connection = Depends(get_db),
):
    selling_price = round(payload.base_cost * 1.25, 2)
    cur = db.execute(
        """
        INSERT INTO products (
            name, description, category_slug, distributor_id, base_cost, selling_price,
            unit_label, stock_qty, raw_image_url, promo_image_url, promo_gif_url,
            selected_media_type, is_approved, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
        """,
        (
            payload.name.strip(),
            payload.description,
            payload.category_slug,
            distributor["id"],
            payload.base_cost,
            selling_price,
            payload.unit_label,
            payload.stock_qty,
            payload.raw_image_url,
            payload.promo_image_url,
            payload.promo_gif_url,
            payload.selected_media_type,
        ),
    )
    db.commit()
    return {"id": cur.lastrowid, "message": "Item submitted for Admin rate-card approval", "is_approved": False}


@app.get("/api/distributor/products")
def distributor_list_products(distributor: dict = Depends(require_distributor), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT * FROM products WHERE distributor_id = ? ORDER BY id DESC",
        (distributor["id"],),
    ).fetchall()
    sold_rows = db.execute(
        "SELECT product_id, COALESCE(SUM(quantity), 0) as qty FROM order_items WHERE distributor_id = ? GROUP BY product_id",
        (distributor["id"],),
    ).fetchall()
    sold_map = {r["product_id"]: int(r["qty"]) for r in sold_rows}
    return [
        {
            "id": p["id"],
            "name": p["name"],
            "category_slug": p["category_slug"],
            "base_cost": p["base_cost"],
            "selling_price": p["selling_price"],
            "unit_label": p["unit_label"],
            "stock_qty": p["stock_qty"],
            "units_sold": sold_map.get(p["id"], 0),
            "promo_image_url": p["promo_image_url"],
            "promo_gif_url": p["promo_gif_url"],
            "selected_media_type": p["selected_media_type"],
            "is_approved": bool(p["is_approved"]),
            "is_active": bool(p["is_active"]),
        }
        for p in rows
    ]


class DistributorUpdateProductRequest(BaseModel):
    base_cost: float | None = Field(default=None, gt=0)
    stock_qty: int | None = Field(default=None, ge=0)
    unit_label: str | None = None
    raw_image_url: str | None = None
    promo_image_url: str | None = None
    promo_gif_url: str | None = None
    is_active: bool | None = None


@app.patch("/api/distributor/products/{product_id}")
def distributor_update_product(
    product_id: int,
    payload: DistributorUpdateProductRequest,
    distributor: dict = Depends(require_distributor),
    db: sqlite3.Connection = Depends(get_db),
):
    prod = db.execute(
        "SELECT * FROM products WHERE id = ? AND distributor_id = ?",
        (product_id, distributor["id"]),
    ).fetchone()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    updates = payload.model_dump(exclude_unset=True)
    if updates:
        cols = [f"{k} = ?" for k in updates]
        vals = [int(v) if isinstance(v, bool) else v for v in updates.values()] + [product_id]
        db.execute(f"UPDATE products SET {', '.join(cols)} WHERE id = ?", vals)
        db.commit()
    return {"id": product_id, "updated": True}


@app.get("/api/distributor/orders")
def distributor_orders(distributor: dict = Depends(require_distributor), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        """
        SELECT oi.*, o.shipping_address, o.gift_note, o.payment_method, o.payment_status,
               u.name AS customer_name, u.phone AS customer_phone, u.email AS customer_email
        FROM order_items oi
        JOIN orders o ON oi.order_id = o.id
        JOIN users u ON o.customer_id = u.id
        WHERE oi.distributor_id = ?
        ORDER BY oi.id DESC
        """,
        (distributor["id"],),
    ).fetchall()
    return [
        {
            "order_item_id": it["id"],
            "order_id": it["order_id"],
            "product_name": it["product_name"],
            "unit_label": it["unit_label"],
            "quantity": it["quantity"],
            "base_cost": it["base_cost"],
            "fulfillment_status": it["fulfillment_status"],
            "customer_name": it["customer_name"],
            "customer_phone": it["customer_phone"],
            "customer_email": it["customer_email"],
            "shipping_address": it["shipping_address"],
            "gift_note": it["gift_note"],
            "payment_method": it["payment_method"],
            "payment_status": it["payment_status"],
        }
        for it in rows
    ]


@app.patch("/api/distributor/orders/{order_item_id}/dispatch")
def distributor_dispatch_item(
    order_item_id: int,
    distributor: dict = Depends(require_distributor),
    db: sqlite3.Connection = Depends(get_db),
):
    row = db.execute(
        "SELECT id FROM order_items WHERE id = ? AND distributor_id = ?",
        (order_item_id, distributor["id"]),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Order item not found")
    db.execute("UPDATE order_items SET fulfillment_status = 'DISPATCHED' WHERE id = ?", (order_item_id,))
    db.commit()
    return {"order_item_id": order_item_id, "fulfillment_status": "DISPATCHED"}


@app.get("/api/distributor/payouts")
def distributor_payouts(distributor: dict = Depends(require_distributor), db: sqlite3.Connection = Depends(get_db)):
    payouts = db.execute(
        "SELECT * FROM payouts WHERE distributor_id = ? ORDER BY id DESC",
        (distributor["id"],),
    ).fetchall()
    earned = db.execute(
        "SELECT COALESCE(SUM(base_cost * quantity), 0) FROM order_items WHERE distributor_id = ?",
        (distributor["id"],),
    ).fetchone()[0]
    paid = sum(p["amount"] for p in payouts if p["status"] == "PAID")
    return {
        "total_earned": round(float(earned or 0), 2),
        "total_paid": round(float(paid), 2),
        "pending_balance": round(max(0.0, float(earned or 0) - float(paid)), 2),
        "history": [dict(p) for p in payouts],
    }


@app.get("/api/distributor/alerts")
def distributor_alerts(distributor: dict = Depends(require_distributor), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT * FROM alerts WHERE recipient_role = 'distributor' AND recipient_id = ? ORDER BY id DESC LIMIT 30",
        (distributor["id"],),
    ).fetchall()
    unread = sum(1 for r in rows if not r["is_read"] and r["channel"] == "PORTAL")
    return {"unread_count": unread, "alerts": [dict(r) for r in rows]}


@app.post("/api/distributor/alerts/mark-read")
def distributor_mark_alerts_read(distributor: dict = Depends(require_distributor), db: sqlite3.Connection = Depends(get_db)):
    db.execute(
        "UPDATE alerts SET is_read = 1 WHERE recipient_role = 'distributor' AND recipient_id = ?",
        (distributor["id"],),
    )
    db.commit()
    return {"ok": True}


# ─── Admin Panel (Full Control) ───────────────────────────────────────────────
@app.get("/api/admin/overview")
def admin_overview(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    total_revenue = db.execute("SELECT COALESCE(SUM(total_amount), 0) FROM orders").fetchone()[0]
    total_orders = db.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    total_customers = db.execute("SELECT COUNT(*) FROM users WHERE role = 'customer'").fetchone()[0]
    total_distributors = db.execute("SELECT COUNT(*) FROM users WHERE role = 'distributor'").fetchone()[0]

    categories = db.execute("SELECT slug, name FROM categories").fetchall()
    cat_sales = []
    for c in categories:
        row = db.execute(
            "SELECT COALESCE(SUM(unit_price * quantity), 0), COALESCE(SUM(quantity), 0) FROM order_items WHERE category_slug = ?",
            (c["slug"],),
        ).fetchone()
        cat_sales.append(
            {
                "category_slug": c["slug"],
                "category_name": c["name"],
                "revenue": round(float(row[0] or 0), 2),
                "units_sold": int(row[1] or 0),
                "has_sales": int(row[1] or 0) > 0,
            }
        )

    sold_ids = {r[0] for r in db.execute("SELECT DISTINCT product_id FROM order_items").fetchall()}
    all_prods = db.execute("SELECT id, name, category_slug, selling_price FROM products").fetchall()
    zero_sales_products = [dict(p) for p in all_prods if p["id"] not in sold_ids]

    return {
        "total_revenue": round(float(total_revenue or 0), 2),
        "total_orders": total_orders,
        "total_customers": total_customers,
        "total_distributors": total_distributors,
        "category_sales": cat_sales,
        "zero_sales_products": zero_sales_products,
    }


@app.get("/api/admin/distributors")
def admin_list_distributors(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    dists = db.execute("SELECT * FROM users WHERE role = 'distributor' ORDER BY id DESC").fetchall()
    result = []
    for d in dists:
        earned = db.execute(
            "SELECT COALESCE(SUM(base_cost * quantity), 0) FROM order_items WHERE distributor_id = ?",
            (d["id"],),
        ).fetchone()[0]
        paid = db.execute(
            "SELECT COALESCE(SUM(amount), 0) FROM payouts WHERE distributor_id = ? AND status = 'PAID'",
            (d["id"],),
        ).fetchone()[0]
        result.append(
            {
                "id": d["id"],
                "name": d["name"],
                "email": d["email"],
                "phone": d["phone"],
                "internal_partner_name": d["internal_partner_name"],
                "is_verified": bool(d["is_verified"]),
                "is_active": bool(d["is_active"]),
                "total_earned": round(float(earned or 0), 2),
                "total_paid": round(float(paid or 0), 2),
                "pending_balance": round(max(0.0, float(earned or 0) - float(paid or 0)), 2),
            }
        )
    return result


@app.post("/api/orders/{order_id}/cancel")
def cancel_my_order(
    order_id: int,
    customer: dict = Depends(require_verified_user),
    db: sqlite3.Connection = Depends(get_db),
):
    order = db.execute(
        "SELECT * FROM orders WHERE id = ? AND customer_id = ?",
        (order_id, customer["id"]),
    ).fetchone()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["order_status"] in ("DELIVERED", "CANCELLED"):
        raise HTTPException(status_code=400, detail=f"Cannot cancel order in {order['order_status']} state")
    items = db.execute("SELECT product_id, quantity FROM order_items WHERE order_id = ?", (order_id,)).fetchall()
    for it in items:
        db.execute("UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?", (it["quantity"], it["product_id"]))
    db.execute("UPDATE orders SET order_status = 'CANCELLED' WHERE id = ?", (order_id,))
    db.commit()
    return {"order_id": order_id, "order_status": "CANCELLED"}


@app.patch("/api/admin/orders/{order_id}/status")
def admin_update_order_status(
    order_id: int,
    payload: OrderStatusRequest,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    order = db.execute("SELECT id FROM orders WHERE id = ?", (order_id,)).fetchone()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    db.execute("UPDATE orders SET order_status = ? WHERE id = ?", (payload.order_status, order_id))
    if payload.order_status == "DELIVERED":
        db.execute("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", (order_id,))
    db.commit()
    return {"order_id": order_id, "order_status": payload.order_status}


@app.post("/api/ratings/user")
def rate_user_account(
    payload: UserRatingRequest,
    rater: dict = Depends(require_verified_user),
    db: sqlite3.Connection = Depends(get_db),
):
    target = db.execute("SELECT id, name, role FROM users WHERE id = ?", (payload.target_user_id,)).fetchone()
    if not target:
        raise HTTPException(status_code=404, detail="Target account not found")
    cur = db.execute(
        "INSERT INTO user_ratings (rater_id, target_user_id, order_id, rating, comment) VALUES (?, ?, ?, ?, ?)",
        (rater["id"], payload.target_user_id, payload.order_id, payload.rating, payload.comment.strip()),
    )
    db.commit()
    return {"id": cur.lastrowid, "target_user_id": payload.target_user_id, "rating": payload.rating}


@app.get("/api/ratings/user/{user_id}")
def get_user_ratings(user_id: int, db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT ur.*, u.name as rater_name FROM user_ratings ur JOIN users u ON ur.rater_id = u.id WHERE ur.target_user_id = ? ORDER BY ur.id DESC",
        (user_id,),
    ).fetchall()
    avg = db.execute("SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM user_ratings WHERE target_user_id = ?", (user_id,)).fetchone()
    return {
        "avg_rating": round(float(avg["avg_r"]), 1) if avg and avg["cnt"] > 0 else 5.0,
        "count": int(avg["cnt"] or 0),
        "reviews": [dict(r) for r in rows],
    }


@app.get("/api/admin/settings")
def get_admin_settings(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute("SELECT key, value FROM app_settings").fetchall()
    return {r["key"]: r["value"] for r in rows}


@app.post("/api/admin/settings")
def save_admin_settings(
    payload: SettingsPayload,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    for k, v in payload.settings.items():
        db.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)", (k, str(v)))
    db.commit()
    return {"saved": len(payload.settings)}


@app.get("/api/payments/gateway-info")
def payment_gateway_info(db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute("SELECT key, value FROM app_settings WHERE key LIKE 'pg_%'").fetchall()
    cfg = {r["key"]: r["value"] for r in rows}
    return {
        "provider": cfg.get("pg_provider", "Razorpay / UPI"),
        "mode": cfg.get("pg_mode", "TEST"),
        "upi_vpa": cfg.get("pg_upi_vpa", "buymecart@okicici"),
    }


@app.post("/api/admin/distributors")
def admin_create_distributor(
    payload: AdminCreateDistributorRequest,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    if db.execute("SELECT id FROM users WHERE email = ?", (payload.email.lower(),)).fetchone():
        raise HTTPException(status_code=400, detail="Email already exists")
    cur = db.execute(
        """
        INSERT INTO users (name, email, phone, password_hash, role, is_verified, is_active, internal_partner_name)
        VALUES (?, ?, ?, ?, 'distributor', 1, 1, ?)
        """,
        (
            payload.name.strip(),
            payload.email.lower(),
            payload.phone,
            hash_password(payload.password),
            payload.internal_partner_name.strip(),
        ),
    )
    db.commit()
    return {"id": cur.lastrowid, "message": "Distributor created & activated"}


@app.get("/api/admin/products")
def admin_list_products(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    items = db.execute("SELECT * FROM products ORDER BY id DESC").fetchall()
    dists = db.execute("SELECT id, name, internal_partner_name FROM users WHERE role = 'distributor'").fetchall()
    dist_lookup = {d["id"]: (d["internal_partner_name"] or d["name"]) for d in dists}
    return [
        {
            "id": p["id"],
            "name": p["name"],
            "category_slug": p["category_slug"],
            "internal_partner": dist_lookup.get(p["distributor_id"], "Partner"),
            "base_cost": p["base_cost"],
            "selling_price": p["selling_price"],
            "unit_label": p["unit_label"],
            "stock_qty": p["stock_qty"],
            "promo_image_url": p["promo_image_url"],
            "promo_gif_url": p["promo_gif_url"],
            "is_approved": bool(p["is_approved"]),
            "is_active": bool(p["is_active"]),
        }
        for p in items
    ]


@app.patch("/api/admin/products/{product_id}")
def admin_update_product(
    product_id: int,
    payload: AdminUpdateProductRequest,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    prod = db.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    updates = payload.model_dump(exclude_unset=True)
    if updates:
        cols = []
        vals = []
        for k, v in updates.items():
            cols.append(f"{k} = ?")
            vals.append(int(v) if isinstance(v, bool) else v)
        vals.append(product_id)
        db.execute(f"UPDATE products SET {', '.join(cols)} WHERE id = ?", vals)
        db.commit()
    updated = db.execute("SELECT id, selling_price, is_approved FROM products WHERE id = ?", (product_id,)).fetchone()
    return {"id": updated["id"], "selling_price": updated["selling_price"], "is_approved": bool(updated["is_approved"])}


@app.get("/api/admin/rate-card/export")
def admin_export_rate_card(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "BuyMeCart Rate Card"
    ws.append(["Product ID", "Product Name", "Category", "Unit", "Base Cost", "Selling Price", "Stock", "Approved"])
    for p in db.execute("SELECT * FROM products ORDER BY id ASC").fetchall():
        ws.append([p["id"], p["name"], p["category_slug"], p["unit_label"], p["base_cost"], p["selling_price"], p["stock_qty"], bool(p["is_approved"])])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=buymecart_rate_card.xlsx"},
    )


@app.get("/api/admin/monthly-export")
def admin_monthly_export(month: str | None = None, admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    from datetime import datetime, timezone
    target_month = month or datetime.now(timezone.utc).strftime("%Y-%m")
    wb = openpyxl.Workbook()

    # Sheet 1: Monthly Summary
    ws_sum = wb.active
    ws_sum.title = "Monthly Summary"
    orders = db.execute(
        "SELECT * FROM orders WHERE substr(created_at, 1, 7) = ? ORDER BY id DESC",
        (target_month,),
    ).fetchall()
    total_rev = sum(float(o["total_amount"]) for o in orders)
    online_rev = sum(float(o["total_amount"]) for o in orders if o["payment_method"] == "ONLINE")
    cod_rev = sum(float(o["total_amount"]) for o in orders if o["payment_method"] == "COD")

    ws_sum.append(["BuyMeCart CA Monthly Audit Report", target_month])
    ws_sum.append(["Metric", "Value"])
    ws_sum.append(["Total Orders", len(orders)])
    ws_sum.append(["Total Revenue (INR)", round(total_rev, 2)])
    ws_sum.append(["Online Paid (INR)", round(online_rev, 2)])
    ws_sum.append(["COD Orders Value (INR)", round(cod_rev, 2)])

    # Sheet 2: Item Movement (Selling vs Not Moving)
    ws_items = wb.create_sheet("Item Movement")
    ws_items.append(["Product ID", "Product Name", "Category", "Partner", "Unit", "Base Cost", "Selling Price", "Units Sold", "Revenue", "Stock Left", "Movement Status"])
    dists = {d["id"]: (d["internal_partner_name"] or d["name"]) for d in db.execute("SELECT id, name, internal_partner_name FROM users WHERE role = 'distributor'").fetchall()}
    for p in db.execute("SELECT * FROM products ORDER BY id ASC").fetchall():
        row = db.execute(
            """
            SELECT COALESCE(SUM(oi.quantity), 0) as qty, COALESCE(SUM(oi.unit_price * oi.quantity), 0) as rev
            FROM order_items oi JOIN orders o ON oi.order_id = o.id
            WHERE oi.product_id = ? AND substr(o.created_at, 1, 7) = ?
            """,
            (p["id"], target_month),
        ).fetchone()
        qty = int(row["qty"] or 0)
        rev = round(float(row["rev"] or 0), 2)
        status_label = "Moving" if qty > 0 else "Not Moving (0 Sales)"
        ws_items.append([p["id"], p["name"], p["category_slug"], dists.get(p["distributor_id"], "Partner"), p["unit_label"], p["base_cost"], p["selling_price"], qty, rev, p["stock_qty"], status_label])

    # Sheet 3: Order Ledger
    ws_ord = wb.create_sheet("Order Ledger")
    ws_ord.append(["Order ID", "Date", "Payment Method", "Payment Status", "Order Status", "Total (INR)"])
    for o in orders:
        ws_ord.append([o["id"], o["created_at"], o["payment_method"], o["payment_status"], o["order_status"], o["total_amount"]])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=buymecart_ca_audit_{target_month}.xlsx"},
    )


@app.post("/api/admin/rate-card/import")
async def admin_import_rate_card(
    file: UploadFile = File(...),
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    raw = await file.read()
    wb = openpyxl.load_workbook(io.BytesIO(raw))
    ws = wb.active
    updated = 0
    for row in ws.iter_rows(min_row=2, values_only=True):
        if not row or not row[0]:
            continue
        prod_id = int(row[0])
        prod = db.execute("SELECT id FROM products WHERE id = ?", (prod_id,)).fetchone()
        if not prod:
            continue
        if row[4] is not None:
            db.execute("UPDATE products SET base_cost = ? WHERE id = ?", (float(row[4]), prod_id))
        if row[5] is not None:
            db.execute("UPDATE products SET selling_price = ? WHERE id = ?", (float(row[5]), prod_id))
        if len(row) > 6 and row[6] is not None:
            db.execute("UPDATE products SET stock_qty = ? WHERE id = ?", (int(row[6]), prod_id))
        if len(row) > 7 and row[7] is not None:
            db.execute("UPDATE products SET is_approved = ? WHERE id = ?", (1 if bool(row[7]) else 0, prod_id))
        updated += 1
    db.commit()
    return {"updated_count": updated}


@app.post("/api/admin/payouts")
def admin_create_payout(
    payload: AdminPayoutRequest,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    dist = db.execute("SELECT id FROM users WHERE id = ? AND role = 'distributor'", (payload.distributor_id,)).fetchone()
    if not dist:
        raise HTTPException(status_code=404, detail="Distributor not found")
    cur = db.execute(
        "INSERT INTO payouts (distributor_id, amount, status, reference_note) VALUES (?, ?, 'PAID', ?)",
        (dist["id"], payload.amount, payload.reference_note),
    )
    db.commit()
    return {"id": cur.lastrowid, "amount": payload.amount, "status": "PAID"}


@app.get("/api/admin/alerts")
def admin_alerts(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT * FROM alerts WHERE recipient_role = 'admin' ORDER BY id DESC LIMIT 40"
    ).fetchall()
    unread = sum(1 for r in rows if not r["is_read"] and r["channel"] == "PORTAL")
    return {"unread_count": unread, "alerts": [dict(r) for r in rows]}


@app.get("/api/admin/orders")
def admin_orders(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    orders = db.execute(
        "SELECT o.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email FROM orders o JOIN users u ON o.customer_id = u.id ORDER BY o.id DESC"
    ).fetchall()
    res = []
    for o in orders:
        items = db.execute(
            "SELECT product_name, unit_label, quantity, unit_price, fulfillment_status FROM order_items WHERE order_id = ?",
            (o["id"],),
        ).fetchall()
        res.append(
            {
                "id": o["id"],
                "customer_name": o["customer_name"],
                "customer_phone": o["customer_phone"],
                "customer_email": o["customer_email"],
                "shipping_address": o["shipping_address"],
                "gift_note": o["gift_note"],
                "total_amount": o["total_amount"],
                "payment_method": o["payment_method"],
                "payment_status": o["payment_status"],
                "order_status": o["order_status"],
                "created_at": o["created_at"],
                "items": [dict(i) for i in items],
            }
        )
    return res


class AdminCreateProductRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str | None = ""
    category_slug: Literal["sweets-snacks", "pickles", "gifts", "toys"]
    distributor_id: int
    base_cost: float = Field(gt=0)
    selling_price: float = Field(gt=0)
    unit_label: str = Field(min_length=1, max_length=60)
    stock_qty: int = Field(ge=0, default=30)


@app.post("/api/admin/products")
def admin_create_product(
    payload: AdminCreateProductRequest,
    admin: dict = Depends(require_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    from media_automation import generate_placeholder_raw_bytes
    raw_bytes = generate_placeholder_raw_bytes(payload.name, (239, 246, 255), (29, 78, 216))
    media = process_product_media(raw_bytes, title=payload.name, category_slug=payload.category_slug, price_label=f"₹{int(payload.selling_price)}")
    cur = db.execute(
        """
        INSERT INTO products (
            name, description, category_slug, distributor_id, base_cost, selling_price,
            unit_label, stock_qty, raw_image_url, promo_image_url, promo_gif_url,
            selected_media_type, is_approved, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'promo_image', 1, 1)
        """,
        (
            payload.name.strip(),
            payload.description,
            payload.category_slug,
            payload.distributor_id,
            payload.base_cost,
            payload.selling_price,
            payload.unit_label,
            payload.stock_qty,
            media["raw_image_url"],
            media["promo_image_url"],
            media["promo_gif_url"],
        ),
    )
    db.commit()
    return {"id": cur.lastrowid, "message": "Product created & published to BuyMeCart"}


@app.post("/api/admin/alerts/mark-read")
def admin_mark_alerts_read(admin: dict = Depends(require_admin), db: sqlite3.Connection = Depends(get_db)):
    db.execute("UPDATE alerts SET is_read = 1 WHERE recipient_role = 'admin'")
    db.commit()
    return {"ok": True}
