"use client";

import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import { isPlan, type Plan } from "@/lib/score";

// The user's plan (lose weight, maintain, bulk up), kept in their account's user
// metadata, so it follows them to every device and the Claude connector can read it.
// No database change is needed for it. Until they pick one it reads as "maintain".

let current: Plan | null = null;
let chosen = false; // false until they pick one (or one is found on the account)
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

let loading: Promise<void> | null = null;
function loadPlan() {
  loading ??= supabase.auth
    .getSession()
    .then(({ data }) => {
      const saved = data.session?.user.user_metadata?.plan;
      if (isPlan(saved)) {
        current = saved;
        chosen = true;
      } else current ??= "maintain";
      notify();
    })
    .catch(() => {
      loading = null;
    });
  return loading;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// The plan, and whether the user has picked one.
export function usePlan(): { plan: Plan; chosen: boolean } {
  useEffect(() => {
    void loadPlan();
  }, []);
  const plan = useSyncExternalStore(
    subscribe,
    () => current ?? "maintain",
    () => "maintain" as Plan,
  );
  const picked = useSyncExternalStore(
    subscribe,
    () => chosen,
    () => false,
  );
  return { plan, chosen: picked };
}

export function getPlan(): Plan {
  return current ?? "maintain";
}

export async function savePlan(plan: Plan) {
  const previous = { current, chosen };
  current = plan;
  chosen = true;
  notify();
  const { error } = await supabase.auth.updateUser({ data: { plan } });
  if (error) {
    current = previous.current;
    chosen = previous.chosen;
    notify();
    throw error;
  }
}
