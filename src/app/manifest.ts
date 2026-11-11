import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Snap & Track",
    short_name: "Snap&Track",
    description: "Photo-based calorie and macro tracker",
    start_url: "/",
    display: "standalone",
    background_color: "#fff8f1",
    theme_color: "#e8590c",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
