"use client";

import { useEffect, useState } from "react";
import { DARK_QUERY, STYLE_KEY, THEME_KEY } from "./theme-script";

// Appearance preferences, stored per device. Applied to <html> as
// data-theme (light | dark) and data-style (classic | minimal); the inline
// script in theme-script.ts applies them before first paint.
export type ThemePref = "system" | "light" | "dark";
export type StylePref = "classic" | "minimal";

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    if (v && (allowed as readonly string[]).includes(v)) return v as T;
  } catch {
    // storage blocked (private mode): use the default
  }
  return fallback;
}

function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice still applies until the app reloads
  }
}

export function useTheme(): [ThemePref, (pref: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>("system");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved preference after mount
    setPref(read<ThemePref>(THEME_KEY, ["light", "dark"], "system"));
  }, []);
  const update = (next: ThemePref) => {
    save(THEME_KEY, next === "system" ? null : next);
    const dark = next === "dark" || (next === "system" && matchMedia(DARK_QUERY).matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    setPref(next);
  };
  return [pref, update];
}

export function useStyle(): [StylePref, (pref: StylePref) => void] {
  const [pref, setPref] = useState<StylePref>("classic");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved preference after mount
    setPref(read<StylePref>(STYLE_KEY, ["minimal"], "classic"));
  }, []);
  const update = (next: StylePref) => {
    save(STYLE_KEY, next === "classic" ? null : next);
    document.documentElement.dataset.style = next;
    setPref(next);
  };
  return [pref, update];
}
