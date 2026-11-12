"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/ui/Icon";
import { feedback } from "@/lib/feedback";
import { lockScroll } from "@/lib/scrollLock";

// Full-screen square crop for the profile photo: drag to move, pinch or use
// the slider to zoom. The image always covers the square, so the crop never
// has empty edges. Saves a 512 x 512 JPEG.
const OUT = 512;
const MAX_ZOOM = 4;

export default function AvatarCropper({
  file,
  onCancel,
  onSave,
}: {
  file: File;
  onCancel: () => void;
  onSave: (photo: Blob) => void;
}) {
  useEffect(() => lockScroll(), []); // keep the page behind still
  const [url] = useState(() => URL.createObjectURL(file));
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [frame, setFrame] = useState(300);
  const [zoom, setZoom] = useState(1); // 1 = just covers the square
  const [offset, setOffset] = useState({ x: 0, y: 0 }); // image centre vs frame centre, px
  const imgRef = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => {
    const size = () => setFrame(Math.min(window.innerWidth - 48, 380));
    size();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, []);

  const base = natural ? frame / Math.min(natural.w, natural.h) : 1; // cover scale
  const scale = base * zoom;
  const shown = natural ? { w: natural.w * scale, h: natural.h * scale } : { w: frame, h: frame };

  // Keep the image covering the frame.
  const clamp = (o: { x: number; y: number }, s = scale) => {
    if (!natural) return o;
    const mx = Math.max(0, (natural.w * s - frame) / 2);
    const my = Math.max(0, (natural.h * s - frame) / 2);
    return { x: Math.min(mx, Math.max(-mx, o.x)), y: Math.min(my, Math.max(-my, o.y)) };
  };
  const setZoomClamped = (z: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, z));
    setZoom(next);
    setOffset((o) => clamp(o, base * next));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const point = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, point);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      setZoomClamped(pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.dist));
    } else if (pointers.current.size === 1) {
      setOffset((o) => clamp({ x: o.x + point.x - prev.x, y: o.y + point.y - prev.y }));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const save = () => {
    const img = imgRef.current;
    if (!img || !natural) return;
    // Visible square in image pixels.
    const side = frame / scale;
    const sx = natural.w / 2 - offset.x / scale - side / 2;
    const sy = natural.h / 2 - offset.y / scale - side / 2;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = OUT;
    canvas.getContext("2d")!.drawImage(img, sx, sy, side, side, 0, 0, OUT, OUT);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        feedback("pop", 10);
        onSave(blob);
      },
      "image/jpeg",
      0.88,
    );
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-black text-white"
      role="dialog"
      aria-label="Crop photo"
    >
      <header className="relative z-10 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <button onClick={onCancel} className="min-h-11 px-2 font-semibold" aria-label="Cancel">
          Cancel
        </button>
        <p className="font-semibold">Move and scale</p>
        <button onClick={save} disabled={!natural} className="min-h-11 px-2 font-bold text-[var(--accent)]">
          Save
        </button>
      </header>

      <div className="flex flex-1 items-center justify-center">
        <div
          className="relative touch-none select-none overflow-visible"
          style={{ width: frame, height: frame }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={url}
            alt="Photo to crop"
            draggable={false}
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
            style={{
              width: shown.w,
              height: shown.h,
              transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
            }}
          />
          {/* Dim everything outside the square; thirds grid and a round guide inside. */}
          <div className="pointer-events-none absolute inset-0 rounded-2xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.6)]" />
          <div className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-white/90" />
          <div className="pointer-events-none absolute inset-0 rounded-full border border-white/35" />
          <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/20" />
          <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/20" />
          <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/20" />
          <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/20" />
        </div>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-sm items-center gap-3 px-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <Icon name="minus" size={18} />
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          aria-label="Zoom"
          onChange={(e) => setZoomClamped(Number(e.target.value))}
          className="flex-1 accent-[var(--accent)]"
        />
        <Icon name="plus" size={18} />
      </div>
    </div>
  );
}
