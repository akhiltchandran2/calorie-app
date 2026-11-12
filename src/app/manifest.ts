import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Snap & Track",
    short_name: "Snap&Track",
    description: "Photo-based calorie and macro tracker",
    start_url: "/",
    display: "standalone",
    background_color: "#1e4d45",
    theme_color: "#1e4d45",
    // PNGs rendered from public/icon.svg; the ring sits inside the maskable safe zone.
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
