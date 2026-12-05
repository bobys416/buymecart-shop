"use client";

import React from "react";
import { Star } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "primary",
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
}) {
  const styles: Record<ButtonVariant, string> = {
    primary:
      "bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)] shadow-[var(--shadow-sm)]",
    secondary:
      "bg-[var(--surface-alt)] text-[var(--brand-secondary)] border border-[var(--border)] hover:brightness-95",
    ghost:
      "bg-transparent text-[var(--text)] border border-[var(--border)] hover:bg-[var(--surface-alt)]",
    danger:
      "bg-[var(--danger)] text-white hover:brightness-110",
  };

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-md)] px-4 py-2.5 text-sm font-bold transition disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    >
      {loading ? "Please wait..." : children}
    </button>
  );
}

export function Badge({
  tone = "accent",
  className = "",
  children,
}: {
  tone?: "accent" | "success" | "warning" | "danger" | "neutral";
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    accent: "bg-[var(--brand-accent)] text-[#2B1B12]",
    success: "bg-[var(--success)] text-white",
    warning: "bg-[var(--warning)] text-white",
    danger: "bg-[var(--danger)] text-white",
    neutral: "bg-[var(--surface-alt)] text-[var(--text)] border border-[var(--border)]",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-bold ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={`rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-sm)] ${className}`}
    >
      {children}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-alt)] ${className}`} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="p-8 text-center space-y-3">
      {icon && <div className="mx-auto flex justify-center text-[var(--brand-primary)]">{icon}</div>}
      <h3 className="text-lg font-extrabold text-[var(--text)]">{title}</h3>
      <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">{description}</p>
      {action && <div className="pt-1">{action}</div>}
    </Card>
  );
}

export function PriceBlock({
  price,
  mrp,
  className = "",
}: {
  price: number;
  mrp?: number;
  className?: string;
}) {
  const effectiveMrp = mrp && mrp > price ? mrp : Math.round(price * 1.2);
  const savings = effectiveMrp - price;
  return (
    <div className={`flex flex-wrap items-baseline gap-2 ${className}`}>
      <span className="text-lg font-extrabold text-[var(--text)]">₹{price}</span>
      {savings > 0 && (
        <>
          <span className="text-xs text-[var(--text-muted)] line-through">₹{effectiveMrp}</span>
          <span className="rounded-[var(--radius-sm)] bg-[var(--surface-alt)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--success)]">
            Save ₹{savings}
          </span>
        </>
      )}
    </div>
  );
}

export function RatingStars({ rating, count }: { rating: number; count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-alt)] px-2 py-0.5 text-xs font-bold text-[var(--text)]">
      <Star className="h-3.5 w-3.5 fill-[var(--brand-accent)] text-[var(--brand-accent)]" />
      <span>{rating}</span>
      <span className="text-[var(--text-muted)]">({count})</span>
    </span>
  );
}
