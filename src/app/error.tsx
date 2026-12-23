"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";

// Shown if a screen throws while drawing, instead of a blank white page.
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-xl font-extrabold">Something went wrong</p>
      <p className="text-sm text-muted">Your meals are safe. Try again, or reload the app.</p>
      <div className="flex gap-3">
        <button className="btn-secondary min-h-11 px-5 text-sm" onClick={() => window.location.reload()}>
          Reload
        </button>
        <button className="btn-primary min-h-11 px-5 text-sm" onClick={() => retry()}>
          Try again
        </button>
      </div>
    </main>
  );
}
