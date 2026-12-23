"use client";

import { useEffect, useState } from "react";
import { DEFAULT_GOALS, getGoals, type Goals } from "@/lib/data";

// The scoring itself lives in score.ts so the server can use it too.
export * from "@/lib/score";

// Goals for ratings, read once per app session.
let goalsCache: Goals | null = null;
let goalsRequest: Promise<Goals> | null = null;
export function useRatingGoals(): Goals {
  const [goals, setGoals] = useState<Goals>(goalsCache ?? DEFAULT_GOALS);
  useEffect(() => {
    if (goalsCache) return;
    let live = true;
    goalsRequest ??= getGoals()
      .then((value) => (goalsCache = value))
      .catch(() => {
        goalsRequest = null;
        return DEFAULT_GOALS;
      });
    void goalsRequest.then((value) => live && setGoals(value));
    return () => {
      live = false;
    };
  }, []);
  return goals;
}
// Call after the goals change, so the next rating uses the new ones.
export function forgetRatingGoals(goals?: Goals) {
  goalsCache = goals ?? null;
  goalsRequest = null;
}
