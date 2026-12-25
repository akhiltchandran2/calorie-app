// Caffeine in drinks logged as part of a meal (a chai with breakfast, a cola with
// lunch). Pure, with no imports, so the app, the coach and the server tools that
// Claude reads all count the same way.
//
// Amounts per gram follow the same sources as the caffeine presets (Mayo Clinic's
// caffeine chart for coffee, tea and cola; Red Bull's label for energy drinks), taking
// a gram of a drink as about a millilitre. Every number is an estimate.

export type DrinkGroup = "coffee" | "tea" | "cola" | "energy";
type Rule = { test: RegExp; group: DrinkGroup; mgPerServing: number; servingG: number };

// Not caffeinated, or not a drink, even when the name says tea or coffee.
const NO_CAFFEINE =
  /\b(decaf|decaffeinated|caffeine[- ]?free|herbal|chamomile|camomile|peppermint|mint tea|rooibos|hibiscus|tulsi|lemongrass|butterfly pea|fruit tea|barley tea|ginger lemon honey)\b/;
const NOT_A_DRINK =
  /\b(cake|biscuits?|cookies?|buns?|rusks?|ice ?cream|kulfi|candy|toffee|tiramisu|pudding|mousse|brownies?|truffles?|chocolates?|powder|beans|grounds?|leaves)\b/;

// First match wins, so the specific drinks come before the general ones.
const RULES: Rule[] = [
  {
    test: /\b(energy drink|red ?bull|monster energy|monster|sting|hell energy)\b/,
    group: "energy",
    mgPerServing: 80,
    servingG: 250,
  },
  { test: /\b(cola|coke|pepsi|thums ?up|mountain dew)\b/, group: "cola", mgPerServing: 31, servingG: 330 },
  { test: /\b(espresso|ristretto|doppio)\b/, group: "coffee", mgPerServing: 64, servingG: 30 },
  {
    test: /\b(latte|cappuccino|flat white|mocha|macchiato|cold coffee|frapp[eé]|iced coffee|caf[eé] au lait)\b/,
    group: "coffee",
    mgPerServing: 64, // one shot of espresso in a cup of milk
    servingG: 240,
  },
  { test: /\b(instant coffee|nescaf[eé]|bru)\b/, group: "coffee", mgPerServing: 62, servingG: 240 },
  {
    test: /\b(coffee|kaapi|kapi|americano|french press|cold brew)\b/,
    group: "coffee",
    mgPerServing: 96,
    servingG: 240,
  },
  { test: /\b(green tea|matcha)\b/, group: "tea", mgPerServing: 28, servingG: 240 },
  {
    test: /\b(black tea|sulaimani|suleimani|lemon tea|kattan( chaya)?|iced tea|earl grey|english breakfast|darjeeling)\b/,
    group: "tea",
    mgPerServing: 47,
    servingG: 240,
  },
  // Milk tea is the everyday "tea" in Kerala, so a plain "tea" counts as chai.
  {
    test: /\b(chai|chaya|milk tea|masala tea|ginger tea|cutting|tea)\b/,
    group: "tea",
    mgPerServing: 35,
    servingG: 150,
  },
];

// Which kind of caffeinated drink a name describes, or null if none.
export function drinkGroup(name: string): DrinkGroup | null {
  const n = name.toLowerCase();
  if (NO_CAFFEINE.test(n) || NOT_A_DRINK.test(n)) return null;
  return RULES.find((r) => r.test.test(n))?.group ?? null;
}

// Estimated caffeine in a logged portion of a food, or 0 if it isn't a caffeinated drink.
export function itemCaffeineMg(name: string, grams: number): number {
  const n = name.toLowerCase();
  if (NO_CAFFEINE.test(n) || NOT_A_DRINK.test(n)) return 0;
  const rule = RULES.find((r) => r.test.test(n));
  if (!rule) return 0;
  const g = grams > 0 ? grams : rule.servingG;
  return Math.min(1000, Math.round((rule.mgPerServing * g) / rule.servingG));
}

export type DayDrink = {
  id: string;
  drink: string;
  mg: number;
  taken_at: string;
  // Set when the drink comes from a logged meal: which meal, and its id.
  fromMeal?: { type: string; mealId: string };
};

type MealLike = {
  id?: string;
  eaten_at: string;
  meal_type: string;
  meal_items: { id?: string; name: string; grams: number }[];
};

// Caffeinated drinks inside logged meals, as entries for the caffeine total.
export function mealDrinks(meals: MealLike[]): DayDrink[] {
  return meals.flatMap((meal) =>
    meal.meal_items
      .map((item, i) => ({ item, i, mg: itemCaffeineMg(item.name, Number(item.grams)) }))
      .filter(({ mg }) => mg > 0)
      .map(({ item, i, mg }) => ({
        id: `meal-${meal.id ?? meal.eaten_at}-${item.id ?? i}`,
        drink: item.name,
        mg,
        taken_at: meal.eaten_at,
        fromMeal: { type: meal.meal_type, mealId: meal.id ?? "" },
      })),
  );
}

const SAME_DRINK_WINDOW_MS = 90 * 60 * 1000;

// The day's caffeine: drinks added on the Caffeine card plus drinks in meals. A meal
// drink is left out when a drink of the same kind (tea, coffee, cola, energy) was
// added on the card within 90 minutes of the meal, so one cup isn't counted twice.
export function combineDrinks(logged: DayDrink[], meals: MealLike[]): DayDrink[] {
  const fromMeals = mealDrinks(meals).filter((m) => {
    const group = drinkGroup(m.drink);
    const at = new Date(m.taken_at).getTime();
    return !logged.some(
      (l) =>
        drinkGroup(l.drink) === group &&
        Math.abs(new Date(l.taken_at).getTime() - at) <= SAME_DRINK_WINDOW_MS,
    );
  });
  return [...logged, ...fromMeals].sort((a, b) => a.taken_at.localeCompare(b.taken_at));
}
