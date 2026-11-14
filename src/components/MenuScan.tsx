"use client";

import { useMemo, useRef, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Icon from "@/components/ui/Icon";
import { apiHeaders } from "@/lib/api";
import { toDraft, type DraftItem } from "@/lib/nutrition";
import { useSnackError } from "@/lib/snackbar";

type Remaining = { kcal: number; protein_g: number };
type Dish = {
  name: string;
  description?: string;
  price?: number;
  portion_note: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  grams: number;
};

export default function MenuScan({
  open,
  onClose,
  remaining,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  remaining: Remaining;
  onPick: (r: { title: string; items: DraftItem[] }) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dishes, setDishes] = useState<Dish[] | null>(null);
  const [restaurant, setRestaurant] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useSnackError(error);

  const ranked = useMemo(
    () =>
      [...(dishes ?? [])].sort((a, b) => {
        const aFits = a.kcal <= remaining.kcal;
        const bFits = b.kcal <= remaining.kcal;
        if (aFits !== bFits) return aFits ? -1 : 1;
        if (aFits) return b.protein_g - a.protein_g || a.kcal - b.kcal;
        return a.kcal - b.kcal;
      }),
    [dishes, remaining.kcal],
  );

  async function scan(file?: File) {
    if (!file) return;
    setLoading(true);
    setError("");
    setDishes(null);
    try {
      const image = await resizeImage(file);
      const response = await fetch("/api/menu", {
        method: "POST",
        headers: await apiHeaders(),
        body: JSON.stringify({ image, remaining }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not read this menu");
      setDishes(Array.isArray(json.dishes) ? json.dishes : []);
      setRestaurant(typeof json.restaurant_hint === "string" ? json.restaurant_hint : "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read this menu");
      setDishes(null);
    } finally {
      setLoading(false);
    }
  }

  function pick(dish: Dish) {
    onPick({
      title: dish.name,
      items: [
        toDraft(
          {
            ...dish,
            box: null,
            confidence: 0.5,
          },
          "manual",
        ),
      ],
    });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Scan a menu">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Take or choose a menu photo"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void scan(file);
        }}
      />

      {dishes === null ? (
        <div className="card rounded-2xl bg-surface-2 p-5 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-background text-accent">
            <Icon name="camera" />
          </div>
          <p className="font-semibold">Photograph a printed menu</p>
          <p className="mt-1 text-sm text-muted">
            We’ll estimate typical portions and rank dishes for what’s left today.
          </p>
          <button
            type="button"
            className="btn-primary mt-4 min-h-11 w-full"
            disabled={loading}
            onClick={() => input.current?.click()}
          >
            {loading ? "Reading menu…" : "Take or choose a photo"}
          </button>
          {loading && (
            <p className="mt-3 text-sm text-muted" role="status">
              Reading menu and estimating dishes…
            </p>
          )}
          {error && (
            <p className="mt-3 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
        </div>
      ) : dishes.length === 0 ? (
        <div className="card rounded-2xl bg-surface-2 p-5 text-center">
          <p className="font-semibold">No dishes found</p>
          <p className="mt-1 text-sm text-muted">
            Try a closer, brighter photo where the menu text is clear.
          </p>
          <button
            type="button"
            className="btn-secondary mt-4 min-h-11 w-full"
            onClick={() => input.current?.click()}
          >
            Try another photo
          </button>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            {restaurant ? `${restaurant} · ` : ""}Estimates for typical portions. Ranked by fit and protein.
          </p>
          <div className="space-y-3">
            {ranked.map((dish, index) => {
              const fits = dish.kcal <= remaining.kcal;
              return (
                <article key={`${dish.name}-${index}`} className="rounded-2xl bg-surface-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold">{dish.name}</h3>
                        {fits ? (
                          <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">
                            Best fit
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-muted">Over budget</span>
                        )}
                      </div>
                      {dish.description && <p className="mt-1 text-sm text-muted">{dish.description}</p>}
                      <p className="mt-1 text-xs text-muted">{dish.portion_note}</p>
                    </div>
                    {dish.price !== undefined && (
                      <span className="shrink-0 text-sm text-muted">₹{dish.price}</span>
                    )}
                  </div>
                  <div className={`mt-3 flex items-center justify-between gap-3 ${fits ? "" : "opacity-65"}`}>
                    <p className="text-sm font-semibold tabular-nums">
                      {Math.round(dish.kcal)} kcal · {Math.round(dish.protein_g)} g protein
                    </p>
                    <button type="button" className="btn-secondary min-h-10 px-4" onClick={() => pick(dish)}>
                      Log this
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="mt-4 text-center text-xs text-muted">Nutrition numbers are estimates.</p>
          <button type="button" className="btn-ghost mt-3 w-full" onClick={() => input.current?.click()}>
            Scan another menu
          </button>
        </>
      )}
    </Sheet>
  );
}

async function resizeImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare this photo");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("Could not prepare this photo"))),
      "image/jpeg",
      0.82,
    ),
  );
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read this photo"));
    reader.readAsDataURL(blob);
  });
}
