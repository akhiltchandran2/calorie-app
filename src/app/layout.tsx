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
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
