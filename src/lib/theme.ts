"use client";

import { useEffect, useState } from "react";
import { ACCENT_KEY, DARK_QUERY, STYLE_KEY, THEME_KEY } from "./theme-script";

// Appearance preferences, stored per device. Applied to <html> as
// data-theme (light | dark), data-style (classic | minimal) and data-skin (raw or vivid,
// each with its own Today layout and look); the inline
// script in theme-script.ts applies them before first paint.
export type ThemePref = "system" | "light" | "dark";
export type StylePref = "classic" | "minimal" | "raw" | "vivid";
export const ACCENTS = ["green", "blue", "violet", "orange", "rose"] as const;
export type AccentPref = (typeof ACCENTS)[number];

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

const STYLE_EVENT = "snaptrack-style";

export function useStyle(): [StylePref, (pref: StylePref) => void] {
  const [pref, setPref] = useState<StylePref>("minimal");
  useEffect(() => {
    // Every screen that reads the style follows a change made in Appearance.
    const sync = () => {
      // Glow was retired on Dec 26, 2026: anyone still on it moves to Minimal. Accent and
      // mode are saved separately, so they stay as they were.
      try {
        if (localStorage.getItem(STYLE_KEY) === "glow") localStorage.removeItem(STYLE_KEY);
      } catch {
        // storage blocked: nothing saved to move
      }
      setPref(read<StylePref>(STYLE_KEY, ["classic", "raw", "vivid"], "minimal"));
    };
    sync();
    window.addEventListener(STYLE_EVENT, sync);
    return () => window.removeEventListener(STYLE_EVENT, sync);
  }, []);
  const update = (next: StylePref) => {
    save(STYLE_KEY, next === "minimal" ? null : next);
    const root = document.documentElement;
    // Raw and Vivid build on the Minimal tokens, so they keep data-style="minimal".
    root.dataset.style = next === "classic" ? "classic" : "minimal";
    if (next === "raw" || next === "vivid") root.dataset.skin = next;
    else delete root.dataset.skin;
    setPref(next);
    window.dispatchEvent(new Event(STYLE_EVENT));
  };
  return [pref, update];
}

// Minimal accent color; green is the default.
export function useAccent(): [AccentPref, (pref: AccentPref) => void] {
  const [pref, setPref] = useState<AccentPref>("green");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved preference after mount
    setPref(read<AccentPref>(ACCENT_KEY, ACCENTS, "green"));
  }, []);
  const update = (next: AccentPref) => {
    save(ACCENT_KEY, next === "green" ? null : next);
    document.documentElement.dataset.accent = next;
    setPref(next);
  };
  return [pref, update];
}
