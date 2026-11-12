import type { SVGProps } from "react";

export type IconName =
  | "camera"
  | "pencil"
  | "home"
  | "user"
  | "flame"
  | "trash"
  | "close"
  | "check"
  | "chevron"
  | "plus"
  | "refresh"
  | "image"
  | "calendar"
  | "settings"
  | "bars"
  | "flip"
  | "flash"
  | "shield"
  | "target"
  | "chevron-right";
const paths: Record<IconName, React.ReactNode> = {
  camera: (
    <>
      <path d="M3 8h3l2-3h8l2 3h3v11H3z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  pencil: (
    <>
      <path d="m4 16-.8 4 4-.8L19 7.4 16.6 5z" />
      <path d="m14.8 6.8 2.4 2.4" />
    </>
  ),
  home: (
    <>
      <path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  flame: <path d="M12 22c4 0 7-3 7-7 0-3-2-5-4-8 0 3-2 4-2 4 0-4-2-7-5-9 1 5-3 8-3 13 0 4 3 7 7 7Z" />,
  trash: (
    <>
      <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12 4 4L19 6" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="m21 16-5-5-9 9" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path
        d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1-.1 1.9Z"
        transform="translate(-1 -2)"
      />
    </>
  ),
  bars: <path d="M4 19V9m5 10V5m5 14v-7m5 7V3" />,
  flip: <path d="M20 7h-5l2-2m-2 2 2 2M4 17h5l-2 2m2-2-2-2M5 7a8 8 0 0 1 12-2M19 17a8 8 0 0 1-12 2" />,
  flash: <path d="m13 2-9 12h7l-1 8 10-13h-7z" />,
  shield: <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  "chevron-right": <path d="m9 18 6-6-6-6" />,
  refresh: (
    <>
      <path d="M20 7v5h-5" />
      <path d="M19 12a7 7 0 1 0 1 4" />
    </>
  ),
};
export default function Icon({
  name,
  size = 22,
  filled = false,
  ...props
}: { name: IconName; size?: number; filled?: boolean } & SVGProps<SVGSVGElement>) {
  const fill = filled && (name === "home" || name === "user") ? "currentColor" : "none";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
