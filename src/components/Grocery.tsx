"use client";

import { useCallback, useEffect, useState } from "react";
import { addGrocery, clearCheckedGrocery, getGrocery, toggleGrocery, type GroceryItem } from "@/lib/plan";
import { snackError } from "@/lib/snackbar";

export default function Grocery() {
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await getGrocery());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load grocery list.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await addGrocery([{ name }]);
      setName("");
      await load();
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Could not add item.");
    } finally {
      setBusy(false);
    }
  };
  const grouped = items.reduce<Record<string, GroceryItem[]>>((acc, item) => {
    (acc[item.aisle || "Other"] ||= []).push(item);
    return acc;
  }, {});
  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-2xl bg-surface-2 px-4 py-3"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add grocery item"
          aria-label="Grocery item"
        />
        <button className="btn-primary" disabled={busy || !name.trim()}>
          Add
        </button>
      </form>
      {items.length > 0 && (
        <div className="flex gap-2">
          <button
            className="btn-secondary"
            onClick={() => {
              const text = items
                .map((i) => `${i.checked ? "✓ " : "☐ "}${i.name}${i.quantity ? ` — ${i.quantity}` : ""}`)
                .join("\n");
              if (navigator.share) void navigator.share({ title: "Grocery list", text }).catch(() => {});
              else void navigator.clipboard?.writeText(text);
            }}
          >
            Share list
          </button>
          <button
            className="btn-secondary"
            disabled={!items.some((i) => i.checked)}
            onClick={async () => {
              try {
                await clearCheckedGrocery();
                await load();
              } catch (e) {
                snackError(e instanceof Error ? e.message : "Could not clear checked items.");
              }
            }}
          >
            Clear checked
          </button>
        </div>
      )}
      {loading ? (
        <p className="text-sm text-muted">Loading grocery list…</p>
      ) : error ? (
        <p className="text-sm text-muted">
          {error}{" "}
          <button className="underline" onClick={() => void load()}>
            Retry
          </button>
        </p>
      ) : !items.length ? (
        <p className="text-sm text-muted">Your grocery list is empty.</p>
      ) : (
        Object.entries(grouped).map(([aisle, rows]) => (
          <section key={aisle}>
            <h3 className="mb-2 text-sm font-bold">{aisle}</h3>
            <div className="card space-y-2">
              {rows.map((item) => (
                <label key={item.id} className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={async (e) => {
                      try {
                        await toggleGrocery(item.id, e.target.checked);
                        setItems((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, checked: e.target.checked } : x)),
                        );
                      } catch (err) {
                        snackError(err instanceof Error ? err.message : "Could not update item.");
                      }
                    }}
                  />
                  <span className={item.checked ? "flex-1 text-muted line-through" : "flex-1"}>
                    {item.name}
                  </span>
                  <span className="text-sm text-muted">{item.quantity}</span>
                </label>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
