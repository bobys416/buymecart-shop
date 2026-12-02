"use client";

import { useEffect, useRef, useState } from "react";

export function RainThunderEffect() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const drops = Array.from({ length: 85 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      len: 12 + Math.random() * 18,
      speed: 8 + Math.random() * 10,
      opacity: 0.14 + Math.random() * 0.22,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.lineWidth = 1.2;
      for (const d of drops) {
        ctx.strokeStyle = `rgba(186, 230, 253, ${d.opacity})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 2.5, d.y + d.len);
        ctx.stroke();
        d.y += d.speed;
        d.x -= 1.2;
        if (d.y > canvas.height) {
          d.y = -d.len;
          d.x = Math.random() * (canvas.width + 60);
        }
      }
      animId = requestAnimationFrame(draw);
    };
    draw();

    // Periodic subtle thunder lightning flash
    const thunderTimer = setInterval(() => {
      if (Math.random() > 0.45) {
        setFlash(true);
        setTimeout(() => setFlash(false), 140);
        setTimeout(() => {
          setFlash(true);
          setTimeout(() => setFlash(false), 90);
        }, 220);
      }
    }, 5500);

    return () => {
      cancelAnimationFrame(animId);
      clearInterval(thunderTimer);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <canvas ref={canvasRef} className="h-full w-full" />
      <div
        className={`absolute inset-0 bg-gradient-to-br from-sky-200/25 via-white/15 to-amber-200/15 transition-opacity duration-100 ${
          flash ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
