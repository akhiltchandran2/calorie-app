"use client";

import { useSyncExternalStore } from "react";
import { isModelId, type AiModelId } from "@/lib/models";

// Per-device preferences from Settings, kept in localStorage. Components read
// them with usePref (re-renders on change) or getPref (event handlers).
export type Prefs = {
  sounds: boolean;
  soundInSilent: boolean; // iPhone: play sounds even with the silent switch on
  haptics: boolean;
  motion: boolean; // count-ups and appear animations
  aiModel: AiModelId;
};
const DEFAULTS: Prefs = { sounds: true, soundInSilent: false, haptics: true, motion: true, aiModel: "auto" };
const KEY = "prefs";
export const MOTION_ATTR = "motion"; // <html data-motion="off"> disables appear animations

let cache: Prefs | null = null;
const listeners = new Set<() => void>();

function load(): Prefs {
  if (cache) return cache;
  let saved: Partial<Prefs> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    // storage blocked or corrupt: use defaults
  }
  cache = {
    sounds: typeof saved.sounds === "boolean" ? saved.sounds : DEFAULTS.sounds,
    soundInSilent: typeof saved.soundInSilent === "boolean" ? saved.soundInSilent : DEFAULTS.soundInSilent,
    haptics: typeof saved.haptics === "boolean" ? saved.haptics : DEFAULTS.haptics,
    motion: typeof saved.motion === "boolean" ? saved.motion : DEFAULTS.motion,
    aiModel: isModelId(saved.aiModel) ? saved.aiModel : DEFAULTS.aiModel,
  };
  return cache;
}

export function getPref<K extends keyof Prefs>(key: K): Prefs[K] {
  return typeof window === "undefined" ? DEFAULTS[key] : load()[key];
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  cache = { ...load(), [key]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // storage blocked: applies until reload
  }
  if (key === "motion") document.documentElement.dataset[MOTION_ATTR] = value ? "on" : "off";
  listeners.forEach((l) => l());
}

// Motion is also off when the phone asks for reduced motion.
export function motionEnabled() {
  return getPref("motion") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function usePref<K extends keyof Prefs>(key: K): Prefs[K] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => load()[key],
    () => DEFAULTS[key],
  );
}
