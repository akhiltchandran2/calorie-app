import type { Meal } from "@/lib/data";
import type { MealType } from "@/components/ui/types";

// Things the Minimal Today screen has that the Raw and Vivid layouts also show,
// in their own look. Today.tsx builds this once and hands it to whichever layout is on.
export type DayExtras = {
  // Apple Health is linked: show a button that runs the sync shortcut.
  healthLinked: boolean;
  syncHref: string;
  // The streak's full sentence, shown when the streak is tapped.
  streakText: string;
  freezesUsed: number;
  onStreak: () => void;
  // Meal types eaten the day before but not yet today, to log again in one tap.
  repeatable: { type: MealType; group: Meal[]; kcal: number }[];
  repeating: MealType | null;
  onRepeat: (type: MealType, group: Meal[]) => void;
  // Share the day as an image.
  onShare: () => void;
  sharing: boolean;
  // Try loading the day again after an error.
  onRetry: () => void;
  // Minutes asleep the night before the chosen day, from Apple Health, or null.
  sleepMin: number | null;
  // Goes up when a meal is logged, so the layout can play its small success animation.
  celebrate: number;
};
