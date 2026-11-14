import type { Meal } from "@/lib/data";

const references = [
  { key: "iron_mg", label: "Iron", unit: "mg", reference: 17 },
  { key: "calcium_mg", label: "Calcium", unit: "mg", reference: 1000 },
  { key: "folate_ug", label: "Folate", unit: "µg", reference: 300 },
  { key: "b12_ug", label: "Vitamin B12", unit: "µg", reference: 2.2 },
] as const;

export default function MicrosCard({ meals }: { meals: Meal[] }) {
  const items = meals.flatMap((meal) => meal.meal_items);
  const known = items.filter((item) => references.some(({ key }) => item[key] != null));
  if (!known.length) return null;

  return (
    <section className="card p-4" aria-label="Micronutrients">
      <h2 className="font-semibold">Micronutrients</h2>
      <p className="mt-1 text-sm text-muted">Daily reference for an adult man · ICMR-NIN 2020</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {references.map(({ key, label, unit, reference }) => {
          const total = items.reduce((sum, item) => sum + (item[key] == null ? 0 : Number(item[key])), 0);
          const count = items.filter((item) => item[key] != null).length;
          if (!count) return null;
          return (
            <div key={key} className="rounded-2xl bg-surface-2 p-3">
              <div className="text-sm font-medium">{label}</div>
              <div className="mt-1 tabular-nums">
                {Number(total.toFixed(1))} / {reference} {unit}
              </div>
              <div className="text-xs text-muted">
                from {count} of {items.length} foods
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
