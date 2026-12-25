import type { Metadata } from "next";
import type { ReactNode } from "react";

// A demo of the layouts with made-up meals, for checking the look. No account data.
export const metadata: Metadata = { title: "Snap & Track preview", robots: { index: false, follow: false } };

export default function PreviewLayout({ children }: { children: ReactNode }) {
  return children;
}
