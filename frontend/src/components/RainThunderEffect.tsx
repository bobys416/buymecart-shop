"use client";

export function RainThunderEffect() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      {/* Disciplined Navy + Subtle Orange Ambient Glow */}
      <div className="absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#132f63]/45 blur-3xl" />
      <div className="absolute right-[-8rem] top-1/4 h-[26rem] w-[26rem] rounded-full bg-orange-500/15 blur-3xl" />
      <div className="absolute bottom-[-8rem] left-1/3 h-[24rem] w-[24rem] rounded-full bg-orange-500/10 blur-3xl" />
    </div>
  );
}
