// Rough high-protein options, used when no saved meal fits what's left.
// Shared by the Today screen and the afternoon protein nudge.
export type ProteinIdea = { name: string; kcal: number; protein: number; bulk?: boolean };

export const PROTEIN_IDEAS: ProteinIdea[] = [
  { name: "6 egg whites", kcal: 100, protein: 22 },
  { name: "Whey with water, 1 scoop", kcal: 120, protein: 24 },
  { name: "Greek yogurt, 200 g", kcal: 150, protein: 18 },
  { name: "3 boiled eggs", kcal: 210, protein: 18 },
  { name: "Soya chunk curry, 50 g dry", kcal: 200, protein: 26 },
  { name: "Grilled chicken, 150 g", kcal: 250, protein: 46 },
  { name: "Tawa fish fry, 150 g", kcal: 280, protein: 32 },
  { name: "Paneer bhurji, 100 g paneer", kcal: 300, protein: 19 },
  { name: "Kadala curry, 1 katori", kcal: 210, protein: 11 },
  // Denser picks that help a bulk reach its calories too.
  { name: "Banana peanut butter milkshake", kcal: 450, protein: 20, bulk: true },
  { name: "Chicken biryani, half plate, with raita", kcal: 520, protein: 30, bulk: true },
  { name: "2 egg omelette with 2 chapatis", kcal: 420, protein: 20, bulk: true },
  { name: "Whey with milk and oats", kcal: 400, protein: 35, bulk: true },
];

// The food that closes most of the protein gap within the calories left:
// a saved meal first, else an idea. Ties go to fewer calories.
export function pickProteinFood(
  proteinLeft: number,
  kcalLeft: number,
  saved: { name: string; kcal: number; protein: number }[] = [],
): ProteinIdea | null {
  const fits = (f: { kcal: number; protein: number }) => f.kcal > 0 && f.kcal <= kcalLeft && f.protein >= 10;
  const rank = (a: ProteinIdea, b: ProteinIdea) =>
    Math.min(b.protein, proteinLeft) - Math.min(a.protein, proteinLeft) || a.kcal - b.kcal;
  const own = saved.filter(fits).sort(rank)[0];
  if (own) return own;
  return PROTEIN_IDEAS.filter((i) => !i.bulk && fits(i)).sort(rank)[0] ?? null;
}
