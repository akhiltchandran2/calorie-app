"use client";
import Icon from "./Icon";
import { feedback } from "@/lib/feedback";
export default function TabBar({
  tab,
  onTab,
  onCamera,
}: {
  tab: "today" | "me";
  onTab: (tab: "today" | "me") => void;
  onCamera: () => void;
}) {
  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex justify-center border-t border-black/5 bg-surface pb-[max(0.5rem,env(safe-area-inset-bottom))] dark:border-white/10"
    >
      <div className="flex h-[76px] w-full max-w-md items-center justify-around px-8">
        <button
          onClick={() => {
            if (tab !== "today") feedback("tap", 8);
            onTab("today");
          }}
          aria-current={tab === "today" ? "page" : undefined}
          className={`flex min-h-11 min-w-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${tab === "today" ? "text-foreground" : "text-muted"}`}
        >
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${tab === "today" ? "bg-peach" : ""}`}
          >
            <Icon name="home" filled={tab === "today"} />
          </span>
          <span>Today</span>
        </button>
        <button
          onClick={() => {
            feedback("pop", 10);
            onCamera();
          }}
          aria-label="Snap a meal"
          className="-mt-9 flex h-16 w-16 items-center justify-center rounded-full bg-ink text-[var(--ink-fg)] shadow-lg transition-transform active:scale-90"
        >
          <Icon name="camera" size={28} filled />
        </button>
        <button
          onClick={() => {
            if (tab !== "me") feedback("tap", 8);
            onTab("me");
          }}
          aria-current={tab === "me" ? "page" : undefined}
          className={`flex min-h-11 min-w-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${tab === "me" ? "text-foreground" : "text-muted"}`}
        >
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${tab === "me" ? "bg-peach" : ""}`}
          >
            <Icon name="user" filled={tab === "me"} />
          </span>
          <span>Me</span>
        </button>
      </div>
    </nav>
  );
}
