"use client";

import { useState } from "react";

// A meal photo that fills its parent. A shimmer and a small spinner show
// until the image has fully downloaded, then it fades in, so a slow photo
// never appears as a half-drawn strip. If it fails, the plain tile shows.
export default function MealPhoto({ url, spinner = "size-5" }: { url: string; spinner?: string }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const ready = loaded === url;
  if (failed === url) return null;
  return (
    <span
      className="absolute inset-0 block overflow-hidden"
      role={ready ? undefined : "status"}
      aria-label={ready ? undefined : "Loading photo"}
    >
      {!ready && (
        <span className="skeleton absolute inset-0 flex items-center justify-center">
          <span
            className={`${spinner} animate-spin rounded-full border-2 border-brand border-r-transparent`}
            aria-hidden
          />
        </span>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        decoding="async"
        // A cached image can finish before React attaches onLoad.
        ref={(img) => {
          if (img?.complete && img.naturalWidth) setLoaded(url);
        }}
        onLoad={() => setLoaded(url)}
        onError={() => setFailed(url)}
        className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${
          ready ? "opacity-100" : "opacity-0"
        }`}
      />
    </span>
  );
}
