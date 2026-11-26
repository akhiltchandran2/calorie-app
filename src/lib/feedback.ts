"use client";

import { getPref } from "@/lib/prefs";

// Small synthesized sounds (Web Audio, no files) and haptic taps. Both follow
// the Sounds and Haptics settings and fail silently where unsupported.

// Safari's Audio Session API (iOS 16.4+). "auto" lets web sounds follow the
// silent switch; "transient" plays through it and briefly lowers other audio.
// Recording needs "play-and-record": in any other type iOS refuses the mic
// with InvalidStateError, so the recorder switches it while the mic is on.
type AudioSessionNav = Navigator & { audioSession?: { type: string } };
let recordingAudio = false;
function applyAudioSession() {
  const session = (navigator as AudioSessionNav).audioSession;
  if (!session) return;
  const type = recordingAudio ? "play-and-record" : getPref("soundInSilent") ? "transient" : "auto";
  if (session.type !== type) session.type = type;
}
export function setRecordingAudio(on: boolean) {
  recordingAudio = on;
  try {
    applyAudioSession();
  } catch {
    // ignore: older Safari without the Audio Session API
  }
}

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    applyAudioSession();
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}
// iOS only lets audio start inside a completed gesture (touchend or click,
// not touchstart/pointerdown), and the context only wakes once something
// actually plays. So on each such gesture, until the context is running,
// resume it and play one silent sample.
if (typeof window !== "undefined") {
  const unlock = () => {
    const a = audio();
    if (!a) return;
    try {
      const src = a.createBufferSource();
      src.buffer = a.createBuffer(1, 1, 22050);
      src.connect(a.destination);
      src.start(0);
    } catch {
      // ignore
    }
    void a.resume().then(() => {
      if (a.state !== "running") return;
      for (const type of ["touchend", "click", "keydown"]) window.removeEventListener(type, unlock, true);
    });
  };
  for (const type of ["touchend", "click", "keydown"])
    window.addEventListener(type, unlock, { capture: true, passive: true });
}

function tone(
  freq: number,
  start: number,
  dur: number,
  type: OscillatorType,
  gain: number,
  endFreq?: number,
) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur: number, gain: number) {
  const a = audio();
  if (!a) return;
  const buffer = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = a.createBufferSource();
  const g = a.createGain();
  const filter = a.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 1500;
  g.gain.value = gain;
  src.buffer = buffer;
  src.connect(filter).connect(g).connect(a.destination);
  src.start();
}

export type Sound = "tick" | "tap" | "pop" | "success" | "shutter" | "toggle" | "whoosh" | "refreshed";
const SOUNDS: Record<Sound, () => void> = {
  tick: () => tone(2400, 0, 0.018, "square", 0.04),
  tap: () => tone(900, 0, 0.05, "sine", 0.08, 600),
  pop: () => tone(420, 0, 0.12, "sine", 0.14, 900),
  toggle: () => tone(1200, 0, 0.06, "triangle", 0.08, 1600),
  success: () => {
    tone(784, 0, 0.14, "sine", 0.12); // G5
    tone(1047, 0.09, 0.22, "sine", 0.12); // C6
    tone(1568, 0.18, 0.3, "sine", 0.07); // G6
  },
  // Pull-to-refresh release: a soft rising sweep.
  whoosh: () => {
    noise(0.16, 0.12);
    tone(260, 0, 0.22, "sine", 0.08, 720);
  },
  // Refresh finished: two quick bright notes.
  refreshed: () => {
    tone(1320, 0, 0.08, "sine", 0.09);
    tone(1760, 0.07, 0.14, "sine", 0.08);
  },
  shutter: () => {
    noise(0.06, 0.25);
    setTimeout(() => noise(0.05, 0.18), 70);
  },
};

export function play(sound: Sound) {
  if (!getPref("sounds")) return;
  try {
    SOUNDS[sound]();
  } catch {
    // audio unavailable
  }
}

// Pull-to-refresh stretch: clicks that rise in pitch as the pull grows (0-1).
export function pullTick(progress: number) {
  if (!getPref("sounds")) return;
  try {
    tone(500 + progress * 1100, 0, 0.03, "triangle", 0.05);
  } catch {
    // audio unavailable
  }
}

// iOS Safari has no navigator.vibrate, but toggling an <input switch>
// (iOS 18+) plays the system haptic. Only works during a user gesture.
let switchLabel: HTMLLabelElement | null = null;
function iosHaptic() {
  if (!switchLabel) {
    switchLabel = document.createElement("label");
    switchLabel.ariaHidden = "true";
    switchLabel.style.cssText =
      "position:fixed;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    switchLabel.appendChild(input);
    document.body.appendChild(switchLabel);
  }
  switchLabel.click();
}

export function haptic(pattern: number | number[] = 10) {
  if (!getPref("haptics") || typeof navigator === "undefined") return;
  try {
    if ("vibrate" in navigator) navigator.vibrate(pattern);
    else iosHaptic();
  } catch {
    // unsupported
  }
}

// Sound plus haptic for the common case.
export function feedback(sound: Sound, pattern?: number | number[]) {
  play(sound);
  haptic(pattern);
}
