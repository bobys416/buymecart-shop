from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from database import Base


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, index=True, nullable=False)
    phone = Column(String(30), nullable=True)
    password_hash = Column(String(256), nullable=False)
    role = Column(String(20), nullable=False, default="customer")  # customer | distributor | admin
    is_verified = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    verification_code = Column(String(12), nullable=True)
    # Internal-only supplier/partner label (never exposed to customer storefront)
    internal_partner_name = Column(String(120), nullable=True)
    created_at = Column(DateTime, default=utc_now)

    products = relationship("Product", back_populates="distributor")
    orders = relationship("Order", back_populates="customer")
    payouts = relationship("Payout", back_populates="distributor")


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(60), unique=True, index=True, nullable=False)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(160), nullable=False)
    description = Column(Text, nullable=True)
    category_slug = Column(String(60), ForeignKey("categories.slug"), nullable=False, index=True)
    distributor_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    base_cost = Column(Float, nullable=False, default=0.0)
    selling_price = Column(Float, nullable=False, default=0.0)
    unit_label = Column(String(60), nullable=False, default="500g")
    stock_qty = Column(Integer, nullable=False, default=50)
    raw_image_url = Column(String(300), nullable=True)
    promo_image_url = Column(String(300), nullable=True)
    promo_gif_url = Column(String(300), nullable=True)
    selected_media_type = Column(String(30), nullable=False, default="promo_image")  # promo_image | promo_gif | raw
    is_approved = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utc_now)

    distributor = relationship("User", back_populates="products")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    total_amount = Column(Float, nullable=False)
    payment_method = Column(String(20), nullable=False)  # ONLINE | COD
    payment_status = Column(String(30), nullable=False)  # PAID | COD_PENDING
    order_status = Column(String(30), nullable=False, default="PLACED")  # PLACED | PACKED | DISPATCHED | DELIVERED
    shipping_address = Column(Text, nullable=False)
    gift_note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utc_now)

    customer = relationship("User", back_populates="orders")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    distributor_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    product_name = Column(String(160), nullable=False)
    category_slug = Column(String(60), nullable=False)
    unit_label = Column(String(60), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    base_cost = Column(Float, nullable=False)
    fulfillment_status = Column(String(30), nullable=False, default="PENDING")  # PENDING | DISPATCHED

    order = relationship("Order", back_populates="items")


class Payout(Base):
    __tablename__ = "payouts"

    id = Column(Integer, primary_key=True, index=True)
    distributor_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    status = Column(String(20), nullable=False, default="PAID")  # PENDING | PAID
    reference_note = Column(String(200), nullable=True)
    created_at = Column(DateTime, default=utc_now)

    distributor = relationship("User", back_populates="payouts")
