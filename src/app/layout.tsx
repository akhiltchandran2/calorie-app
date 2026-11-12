import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Google_Sans_Flex } from "next/font/google";
import "./globals.css";
import { THEME_INIT_SCRIPT } from "@/lib/theme-script";

// Self-hosted at build time by next/font: no requests to Google at runtime.
const googleSansFlex = Google_Sans_Flex({
  variable: "--font-app",
  subsets: ["latin"],
  weight: "variable",
  adjustFontFallback: false, // next/font has no metrics for this font yet
});

export const metadata: Metadata = {
  title: "Snap & Track",
  description: "Photo-based calorie and macro tracker",
  // iOS ignores SVG touch icons, so the home-screen icon is a 180px PNG.
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
  appleWebApp: { capable: true, title: "Snap&Track", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#1e4d45",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the inline script sets data-theme before React hydrates.
    <html lang="en" className={`${googleSansFlex.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Splash: in the server HTML so it shows before any JS runs; colors
            come from the theme the head script already applied. page.tsx
            fades it out once the session is known. */}
        <div id="splash" className="splash" role="status" aria-label="Loading Snap & Track">
          {/* The app icon, animated: the arc fills like a day's goal and the dot pops in. */}
          <svg viewBox="0 0 48 48" className="splash-ring" aria-hidden="true">
            <circle cx="24" cy="24" r="18" className="splash-track" />
            <circle cx="24" cy="24" r="18" className="splash-arc" pathLength={100} />
            <circle cx="24" cy="24" r="5" className="splash-dot" />
          </svg>
          <span className="splash-name" aria-hidden="true">
            {Array.from("Snap & Track").map((ch, i) => (
              <span key={i} style={{ animationDelay: `${250 + i * 40}ms` }}>
                {ch === " " ? "\u00a0" : ch}
              </span>
            ))}
          </span>
        </div>
        {children}
      </body>
    </html>
  );
}
