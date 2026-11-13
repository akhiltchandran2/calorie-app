"use client";
import Icon, { type IconName } from "./Icon";
import { feedback } from "@/lib/feedback";

type Tab = "today" | "me";

// Floating pill navigation: frosted, detached from the screen edges. The
// active tab expands into a labelled capsule; the camera sits in the middle.
export default function TabBar({
  tab,
  onTab,
  onCamera,
}: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  onCamera: () => void;
}) {
  const item = (id: Tab, icon: IconName, label: string) => {
    const active = tab === id;
    return (
      <button
        onClick={() => {
          if (!active) feedback("tap", 8);
          onTab(id);
        }}
        aria-current={active ? "page" : undefined}
        aria-label={label}
        className={`flex h-12 min-w-12 items-center justify-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-[background-color,color,padding] duration-300 ease-out ${
          active ? "bg-ink pr-4 text-[var(--ink-fg)]" : "text-muted"
        }`}
      >
        <Icon name={icon} size={22} filled={active} />
        <span
          className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-300 ease-out ${
            active ? "max-w-20 opacity-100" : "max-w-0 opacity-0"
          }`}
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Main navigation"
      className="tabbar-layer pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="tabbar-float pointer-events-auto flex items-center gap-2 rounded-full p-1.5">
        {item("today", "home", "Today")}
        <button
          onClick={() => {
            feedback("pop", 10);
            onCamera();
          }}
          aria-label="Snap a meal"
          className="mx-1 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-md transition-transform active:scale-90"
        >
          <Icon name="camera" size={26} filled />
        </button>
        {item("me", "user", "Me")}
      </div>
    </nav>
  );
}
