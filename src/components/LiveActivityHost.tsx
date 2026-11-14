"use client";

import { useEffect, useRef } from "react";
import { Island, IslandNumber, IslandProgress, IslandProvider, useIsland } from "@/lib/island";
import { subscribeLive, type LiveEvent } from "@/lib/live";
import { motionEnabled } from "@/lib/prefs";
import Icon from "@/components/ui/Icon";

// How long each activity stays before it returns to the island.
const HOLD = { meal: 4200, water: 2600 } as const;
const GREEN = "#30D158";
const BLUE = "#40A9FF";

// Loaded on demand by LiveActivities. Renders the island and turns live
// events into activities; calls onIdle once nothing is showing.
export default function LiveActivityHost({ onIdle }: { onIdle: () => void }) {
  return (
    <IslandProvider reducedMotion={motionEnabled() ? "user" : "always"}>
      <Island placement="viewport" label="Live activities" style={{ zIndex: 95 }} />
      <Driver onIdle={onIdle} />
    </IslandProvider>
  );
}

function Driver({ onIdle }: { onIdle: () => void }) {
  const island = useIsland();
  const islandRef = useRef(island);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const idleRef = useRef(onIdle);
  useEffect(() => {
    islandRef.current = island;
    idleRef.current = onIdle;
  });

  useEffect(() => {
    const all = timers.current;
    const finish = (id: string, after: number) => {
      clearTimeout(all.get(id));
      all.set(
        id,
        setTimeout(() => {
          all.delete(id);
          islandRef.current.end(id);
          if (!all.size) idleRef.current();
        }, after),
      );
    };
    const show = (event: LiveEvent) => {
      if (event.kind === "meal") {
        const kcal = Math.round(event.kcal);
        islandRef.current.start({
          id: "meal",
          label: `${event.title} logged, ${kcal} kilocalories`,
          alert: true,
          compact: {
            leading: <Icon name="check" size={18} color={GREEN} />,
            trailing: <span style={{ color: GREEN, fontWeight: 600, fontSize: 15 }}>+{kcal}</span>,
          },
          expanded: {
            leading: (
              <span style={{ display: "grid", placeItems: "center", height: 44 }}>
                <Icon name="meal" size={28} color={GREEN} />
              </span>
            ),
            center: (
              <span style={{ color: "#fff", fontSize: 15, fontWeight: 600, textAlign: "center" }}>
                {event.title}
                <span style={{ display: "block", color: "#8e8e93", fontSize: 13, fontWeight: 500 }}>
                  Logged
                </span>
              </span>
            ),
            trailing: (
              <span style={{ display: "flex", alignItems: "baseline", gap: 3, height: 44, color: GREEN }}>
                <IslandNumber value={kcal} style={{ fontSize: 26, fontWeight: 600 }} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>kcal</span>
              </span>
            ),
          },
        });
        finish("meal", HOLD.meal);
      } else {
        const goal = Math.max(1, event.goal);
        islandRef.current.start({
          id: "water",
          label: `Water ${event.ml} of ${event.goal} millilitres`,
          compact: {
            leading: <Icon name="water" size={18} filled color={BLUE} />,
            trailing: (
              <span style={{ display: "flex", alignItems: "baseline", gap: 2, color: BLUE, fontWeight: 600 }}>
                <IslandNumber value={event.ml} style={{ fontSize: 15 }} />
                <span style={{ fontSize: 11 }}>ml</span>
              </span>
            ),
          },
          expanded: {
            leading: <Icon name="water" size={26} filled color={BLUE} />,
            center: <span style={{ color: "#fff", fontSize: 15, fontWeight: 600 }}>Water</span>,
            trailing: (
              <span style={{ color: BLUE, fontSize: 15, fontWeight: 600 }}>
                {event.ml.toLocaleString()} / {event.goal.toLocaleString()} ml
              </span>
            ),
            bottom: (
              <IslandProgress value={Math.min(1, event.ml / goal)} color={BLUE} track="#2c2c2e" height={8} />
            ),
          },
        });
        finish("water", HOLD.water);
      }
    };
    const unsubscribe = subscribeLive(show);
    return () => {
      unsubscribe();
      all.forEach(clearTimeout);
      all.clear();
    };
  }, []);

  return null;
}
