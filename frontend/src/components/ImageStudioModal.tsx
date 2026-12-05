"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Eraser, Pipette, RotateCw, Sliders, Sparkles, X } from "lucide-react";

type BackdropMode = "transparent" | "white" | "cream" | "navy";

interface ImageStudioModalProps {
  file: File;
  onCancel: () => void;
  onConfirm: (editedFile: File) => void;
}

export default function ImageStudioModal({ file, onCancel, onConfirm }: ImageStudioModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [loaded, setLoaded] = useState(false);
  const [fitMode, setFitMode] = useState<"cover" | "contain">("cover");
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);

  const [cutoutEnabled, setCutoutEnabled] = useState(false);
  const [tolerance, setTolerance] = useState(42);
  const [feather, setFeather] = useState(12);
  const [targetColor, setTargetColor] = useState<[number, number, number]>([255, 255, 255]);
  const [backdrop, setBackdrop] = useState<BackdropMode>("transparent");
  const [pickMode, setPickMode] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      // Auto-sample top-left corner pixel as default background color
      const tmp = document.createElement("canvas");
      tmp.width = Math.min(img.width, 64);
      tmp.height = Math.min(img.height, 64);
      const tctx = tmp.getContext("2d");
      if (tctx) {
        tctx.drawImage(img, 0, 0, tmp.width, tmp.height);
        const px = tctx.getImageData(2, 2, 1, 1).data;
        setTargetColor([px[0], px[1], px[2]]);
      }
      setLoaded(true);
    };
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const renderToCanvas = (canvas: HTMLCanvasElement, size: number, includeChecker: boolean) => {
    const img = imgRef.current;
    if (!img) return;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);

    // Draw image into offscreen canvas first for clean cutout & filter processing
    const work = document.createElement("canvas");
    work.width = size;
    work.height = size;
    const wctx = work.getContext("2d", { willReadFrequently: true });
    if (!wctx) return;

    wctx.save();
    wctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    wctx.translate(size / 2 + (offsetX / 100) * size, size / 2 + (offsetY / 100) * size);
    wctx.rotate((rotation * Math.PI) / 180);
    const baseScale =
      (fitMode === "cover"
        ? Math.max(size / img.width, size / img.height)
        : Math.min(size / img.width, size / img.height)) * zoom;
    const dw = img.width * baseScale;
    const dh = img.height * baseScale;
    wctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    wctx.restore();

    if (cutoutEnabled) {
      const imgData = wctx.getImageData(0, 0, size, size);
      const d = imgData.data;
      const [tr, tg, tb] = targetColor;
      const tolSq = tolerance * tolerance * 3;
      const maxSq = (tolerance + feather) * (tolerance + feather) * 3;

      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const dr = d[i] - tr;
        const dg = d[i + 1] - tg;
        const db = d[i + 2] - tb;
        const distSq = dr * dr + dg * dg + db * db;
        if (distSq <= tolSq) {
          d[i + 3] = 0;
        } else if (feather > 0 && distSq < maxSq) {
          const ratio = (Math.sqrt(distSq) - Math.sqrt(tolSq)) / Math.max(1, Math.sqrt(maxSq) - Math.sqrt(tolSq));
          d[i + 3] = Math.round(d[i + 3] * Math.max(0, Math.min(1, ratio)));
        }
      }
      wctx.putImageData(imgData, 0, 0);
    }

    // Draw backdrop
    if (backdrop === "white") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
    } else if (backdrop === "cream") {
      ctx.fillStyle = "#fff7ed";
      ctx.fillRect(0, 0, size, size);
    } else if (backdrop === "navy") {
      ctx.fillStyle = "#0f2447";
      ctx.fillRect(0, 0, size, size);
    } else if (includeChecker) {
      const step = 16;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          ctx.fillStyle = ((x / step + y / step) & 1) === 0 ? "#e2e8f0" : "#cbd5e1";
          ctx.fillRect(x, y, step, step);
        }
      }
    }

    ctx.drawImage(work, 0, 0);
  };

  useEffect(() => {
    if (!loaded || !canvasRef.current) return;
    renderToCanvas(canvasRef.current, 420, true);
  });

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);

    if (pickMode) {
      // Sample from the raw image transform without checker
      const sample = document.createElement("canvas");
      const prevCutout = cutoutEnabled;
      const ctx = sample.getContext("2d");
      if (ctx && imgRef.current) {
        sample.width = canvas.width;
        sample.height = canvas.height;
        ctx.save();
        ctx.translate(sample.width / 2 + (offsetX / 100) * sample.width, sample.height / 2 + (offsetY / 100) * sample.height);
        ctx.rotate((rotation * Math.PI) / 180);
        const baseScale =
          (fitMode === "cover"
            ? Math.max(sample.width / imgRef.current.width, sample.height / imgRef.current.height)
            : Math.min(sample.width / imgRef.current.width, sample.height / imgRef.current.height)) * zoom;
        const dw = imgRef.current.width * baseScale;
        const dh = imgRef.current.height * baseScale;
        ctx.drawImage(imgRef.current, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
        const px = ctx.getImageData(Math.max(0, Math.min(sample.width - 1, x)), Math.max(0, Math.min(sample.height - 1, y)), 1, 1).data;
        if (px[3] > 0) {
          setTargetColor([px[0], px[1], px[2]]);
          if (!prevCutout) setCutoutEnabled(true);
        }
      }
      setPickMode(false);
      return;
    }

    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging || !dragStartRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragStartRef.current.x) / rect.width) * 100;
    const dy = ((e.clientY - dragStartRef.current.y) / rect.height) * 100;
    setOffsetX(Math.max(-50, Math.min(50, Math.round(dragStartRef.current.ox + dx))));
    setOffsetY(Math.max(-50, Math.min(50, Math.round(dragStartRef.current.oy + dy))));
  };

  const handleConfirm = () => {
    const outCanvas = document.createElement("canvas");
    renderToCanvas(outCanvas, 720, false);
    const mime = backdrop === "transparent" ? "image/png" : "image/webp";
    const ext = backdrop === "transparent" ? "png" : "webp";
    outCanvas.toBlob(
      (blob) => {
        if (!blob) return;
        const baseName = file.name.replace(/\.[^.]+$/, "");
        onConfirm(new File([blob], `${baseName}-edited.${ext}`, { type: mime }));
      },
      mime,
      0.9
    );
  };

  const resetAll = () => {
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setRotation(0);
    setBrightness(100);
    setContrast(100);
    setCutoutEnabled(false);
    setTolerance(42);
    setFeather(12);
    setBackdrop("transparent");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-orange-300/30 bg-[#0d1f3f] p-5 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/15 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-orange-400" />
            <div>
              <h3 className="text-base font-extrabold">Image Studio — Adjust &amp; Background Cutout</h3>
              <p className="text-[11px] text-amber-200">Use your own photo or a licensed image — avoid watermarked photos.</p>
            </div>
          </div>
          <button onClick={onCancel} className="rounded-xl bg-white/10 p-1.5 text-slate-200 hover:bg-white/20">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {/* Canvas Preview */}
          <div className="flex flex-col items-center space-y-2.5">
            <div className="relative overflow-hidden rounded-2xl border border-orange-300/30 bg-slate-900 shadow-inner">
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={() => setDragging(false)}
                onPointerLeave={() => setDragging(false)}
                className={`h-[320px] w-[320px] touch-none sm:h-[360px] sm:w-[360px] ${
                  pickMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
                }`}
              />
              {pickMode && (
                <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-xl bg-orange-500/95 px-3 py-1.5 text-center text-xs font-bold text-white shadow">
                  Click anywhere on the background to cut it out
                </div>
              )}
            </div>
            <p className="text-[11px] text-blue-200">
              Tip: Drag the image to reposition, or use the eyedropper to pick background color.
            </p>
          </div>

          {/* Controls */}
          <div className="space-y-4 text-xs">
            {/* Adjust Section */}
            <div className="rounded-2xl border border-white/15 bg-white/5 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-extrabold text-orange-300">
                  <Sliders className="h-3.5 w-3.5" /> Adjust Image
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFitMode((m) => (m === "cover" ? "contain" : "cover"))}
                    className="rounded-lg bg-orange-500/20 px-2 py-1 text-[11px] font-bold text-orange-300 hover:bg-orange-500/35"
                  >
                    {fitMode === "cover" ? "Fill Square" : "Fit Inside"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold hover:bg-white/20"
                  >
                    <RotateCw className="h-3 w-3" /> Rotate 90°
                  </button>
                </div>
              </div>

              <label className="block">
                <div className="flex justify-between text-blue-100">
                  <span>Zoom</span>
                  <span>{zoom.toFixed(2)}x</span>
                </div>
                <input type="range" min="0.5" max="2.5" step="0.05" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-orange-500" />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <div className="flex justify-between text-blue-100">
                    <span>Brightness</span>
                    <span>{brightness}%</span>
                  </div>
                  <input type="range" min="60" max="150" value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full accent-orange-500" />
                </label>
                <label className="block">
                  <div className="flex justify-between text-blue-100">
                    <span>Contrast</span>
                    <span>{contrast}%</span>
                  </div>
                  <input type="range" min="60" max="150" value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full accent-orange-500" />
                </label>
              </div>
            </div>

            {/* Cutout Section */}
            <div className="rounded-2xl border border-orange-300/30 bg-orange-500/10 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-extrabold text-orange-300">
                  <Eraser className="h-3.5 w-3.5" /> Background Cutout
                </span>
                <button
                  type="button"
                  onClick={() => setCutoutEnabled((v) => !v)}
                  className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                    cutoutEnabled ? "bg-emerald-500 text-white" : "bg-white/15 text-blue-100 hover:bg-white/25"
                  }`}
                >
                  {cutoutEnabled ? "Cutout ON" : "Cutout OFF"}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                    pickMode ? "bg-orange-500 text-white" : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  <Pipette className="h-3.5 w-3.5" />
                  {pickMode ? "Click Background..." : "Pick BG Color"}
                </button>
                <span
                  className="inline-block h-6 w-6 rounded-lg border border-white/40"
                  style={{ backgroundColor: `rgb(${targetColor[0]}, ${targetColor[1]}, ${targetColor[2]})` }}
                  title="Selected background color"
                />
                <span className="text-[11px] text-blue-100">
                  rgb({targetColor.join(", ")})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <div className="flex justify-between text-blue-100">
                    <span>Tolerance</span>
                    <span>{tolerance}</span>
                  </div>
                  <input type="range" min="10" max="110" value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="w-full accent-orange-500" />
                </label>
                <label className="block">
                  <div className="flex justify-between text-blue-100">
                    <span>Edge Smooth</span>
                    <span>{feather}</span>
                  </div>
                  <input type="range" min="0" max="25" value={feather} onChange={(e) => setFeather(Number(e.target.value))} className="w-full accent-orange-500" />
                </label>
              </div>

              <div>
                <div className="mb-1 text-blue-100 font-semibold">Output Background:</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "transparent", label: "Transparent" },
                      { id: "white", label: "White" },
                      { id: "cream", label: "Cream" },
                      { id: "navy", label: "Navy" },
                    ] as const
                  ).map((b) => (
                    <button
                      type="button"
                      key={b.id}
                      onClick={() => setBackdrop(b.id)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                        backdrop === b.id ? "bg-orange-500 text-white" : "bg-white/10 text-blue-100 hover:bg-white/20"
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={resetAll}
                className="rounded-xl border border-white/20 px-3 py-2 text-xs font-bold text-blue-100 hover:bg-white/10"
              >
                Reset
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCancel}
                  className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 px-4 py-2 text-xs font-extrabold text-white shadow-lg hover:brightness-110"
                >
                  <Check className="h-4 w-4" />
                  Apply &amp; Upload
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
