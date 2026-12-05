"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: "customer" | "distributor" | "admin";
  is_verified: boolean;
  is_active: boolean;
}

export interface StorefrontProduct {
  id: number;
  name: string;
  description: string;
  category_slug: string;
  selling_price: number;
  unit_label: string;
  stock_qty: number;
  display_image_url: string;
  promo_image_url: string;
  promo_gif_url: string;
  avg_rating?: number;
  review_count?: number;
  brand: string;
}

export interface CartItem {
  product: StorefrontProduct;
  quantity: number;
}

interface AppContextType {
  user: UserProfile | null;
  token: string | null;
  authReady: boolean;
  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  setSession: (token: string, user: UserProfile) => void;
  logout: () => void;
  addToCart: (product: StorefrontProduct) => void;
  updateQty: (productId: number, delta: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartTotal: number;
  wishlist: number[];
  toggleWishlist: (productId: number) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  cartPulse: boolean;
  theme: "light" | "dark";
  toggleTheme: () => void;
  toastMsg: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlist, setWishlist] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [cartPulse, setCartPulse] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem("bmc_theme") as "light" | "dark" | null;
    const preferred = savedTheme || "light";
    setTheme(preferred);
    document.documentElement.setAttribute("data-theme", preferred);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      localStorage.setItem("bmc_theme", next);
      document.documentElement.setAttribute("data-theme", next);
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3000);
  };

  useEffect(() => {
    const savedToken = localStorage.getItem("bmc_token");
    const savedCart = localStorage.getItem("bmc_cart");
    const savedWish = localStorage.getItem("bmc_wishlist");
    if (savedCart) {
      try {
        setCart(JSON.parse(savedCart));
      } catch {
        // ignore
      }
    }
    if (savedWish) {
      try {
        setWishlist(JSON.parse(savedWish));
      } catch {
        // ignore
      }
    }
    if (!savedToken) {
      setAuthReady(true);
      return;
    }
    setToken(savedToken);
    apiFetch<{ user: UserProfile }>("/api/auth/me", {}, savedToken)
      .then((res) => setUser(res.user))
      .catch(() => {
        localStorage.removeItem("bmc_token");
        setToken(null);
        setUser(null);
      })
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    localStorage.setItem("bmc_cart", JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem("bmc_wishlist", JSON.stringify(wishlist));
  }, [wishlist]);

  const toggleWishlist = (productId: number) => {
    setWishlist((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const setSession = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem("bmc_token", newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const logout = () => {
    localStorage.removeItem("bmc_token");
    setToken(null);
    setUser(null);
  };

  const addToCart = (product: StorefrontProduct) => {
    setCartPulse(true);
    setTimeout(() => setCartPulse(false), 450);
    showToast(`Added "${product.name}" to cart ✓`);
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.product.id === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const clearCart = () => setCart([]);

  const cartCount = cart.reduce((acc, i) => acc + i.quantity, 0);
  const cartTotal = cart.reduce((acc, i) => acc + i.product.selling_price * i.quantity, 0);

  return (
    <AppContext.Provider
      value={{
        user,
        token,
        authReady,
        cart,
        cartOpen,
        setCartOpen,
        setSession,
        logout,
        addToCart,
        updateQty,
        clearCart,
        cartCount,
        cartTotal,
        wishlist,
        toggleWishlist,
        searchQuery,
        setSearchQuery,
        cartPulse,
        theme,
        toggleTheme,
        toastMsg,
        showToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
