// Live activities: short confirmations shown in a Dynamic Island-style pill
// at the top of the screen (src/components/LiveActivityHost.tsx). On iPhones
// with a Dynamic Island, the installed app's pill sits over the real one, so
// the activity appears to grow out of it.
//
// Screens call liveActivity(); the heavy island engine is only loaded the
// first time an activity starts.

export type LiveEvent =
  { kind: "meal"; title: string; kcal: number } | { kind: "water"; ml: number; goal: number };

type Listener = (event: LiveEvent) => void;
const listeners = new Set<Listener>();
let pending: LiveEvent[] = []; // events sent before the host has loaded
const starters = new Set<() => void>();

export function liveActivity(event: LiveEvent) {
  if (listeners.size) listeners.forEach((l) => l(event));
  else pending.push(event);
  starters.forEach((s) => s());
}

// The host subscribes once loaded and receives anything that was waiting.
export function subscribeLive(listener: Listener) {
  listeners.add(listener);
  const waiting = pending;
  pending = [];
  waiting.forEach(listener);
  return () => {
    listeners.delete(listener);
  };
}

// The lightweight mount point asks to be told when an activity starts.
export function onLiveStart(start: () => void) {
  starters.add(start);
  return () => {
    starters.delete(start);
  };
}
