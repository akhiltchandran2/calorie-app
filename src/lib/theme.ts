"use client";

import { useEffect, useState } from "react";
import { DARK_QUERY, THEME_KEY } from "./theme-script";

// Appearance preference, stored per device. "system" follows the phone setting
// (the inline script in theme-script.ts keeps that live).
export type ThemePref = "system" | "light" | "dark";

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    // storage blocked (private mode): fall back to system
  }
  return "system";
}

export function useTheme(): [ThemePref, (pref: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>("system");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved preference after mount
    setPref(readPref());
  }, []);

  const update = (next: ThemePref) => {
    try {
      if (next === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // storage blocked: the choice still applies until the app reloads
    }
    const dark = next === "dark" || (next === "system" && matchMedia(DARK_QUERY).matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    setPref(next);
  };

  return [pref, update];
}
