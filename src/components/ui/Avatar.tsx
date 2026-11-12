"use client";

import { useState } from "react";

// Profile photo with a loader. `url` is undefined while the signed URL is
// still being fetched, null when there is no photo (shows the initial).
// A shimmer and spinning ring show until the image has actually loaded,
// then it fades in.
export default function Avatar({ url, initial }: { url: string | null | undefined; initial: string }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = !!url && failed !== url;
  const loading = url === undefined || (showPhoto && loaded !== url);
  return (
    <span className="relative flex size-full items-center justify-center overflow-hidden rounded-full">
      {!showPhoto && url !== undefined && <span>{initial}</span>}
      {showPhoto && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          // A cached image can finish before React attaches onLoad.
          ref={(img) => {
            if (img?.complete && img.naturalWidth) setLoaded(url);
          }}
          onLoad={() => setLoaded(url)}
          onError={() => setFailed(url)}
          className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${
            loaded === url ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      {loading && (
        <span aria-label="Loading photo" role="status" className="absolute inset-0">
          <span className="skeleton absolute inset-0 rounded-full" />
          <svg viewBox="0 0 44 44" className="avatar-spin absolute inset-0 size-full" aria-hidden>
            <circle
              cx="22"
              cy="22"
              r="20"
              fill="none"
              stroke="var(--brand)"
              strokeWidth="2.5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray="28 100"
            />
          </svg>
        </span>
      )}
    </span>
  );
}
