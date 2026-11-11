"use client";
import Icon from "./Icon";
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
      className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex h-[68px] w-full max-w-[390px] items-center justify-around rounded-full border border-black/5 bg-surface px-3 shadow-[0_10px_35px_rgba(38,23,14,.18)] dark:border-white/5">
        <button
          onClick={() => onTab("today")}
          aria-current={tab === "today" ? "page" : undefined}
          className={`flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${tab === "today" ? "text-brand" : "text-muted"}`}
        >
          <Icon name="home" />
          <span>Today</span>
        </button>
        <button
          onClick={onCamera}
          aria-label="Snap a meal"
          className="-mt-7 flex h-16 w-16 items-center justify-center rounded-full border-[5px] border-background bg-brand text-white shadow-lg"
        >
          <Icon name="camera" size={27} />
        </button>
        <button
          onClick={() => onTab("me")}
          aria-current={tab === "me" ? "page" : undefined}
          className={`flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${tab === "me" ? "text-brand" : "text-muted"}`}
        >
          <Icon name="user" />
          <span>Me</span>
        </button>
      </div>
    </nav>
  );
}
