"use client";

export function RainThunderEffect() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div
        className="absolute -left-28 -top-28 h-[24rem] w-[24rem] rounded-full blur-3xl opacity-25"
        style={{ background: "var(--brand-accent)" }}
      />
      <div
        className="absolute right-[-6rem] top-1/4 h-[22rem] w-[22rem] rounded-full blur-3xl opacity-15"
        style={{ background: "var(--brand-primary)" }}
      />
    </div>
  );
}
