import type { Metadata } from "next";
import Script from "next/script";
import { themeScript } from "@/components/layout/theme-init";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "TalentLens AI", template: "%s | TalentLens AI" },
  description: "Evidence-driven recruitment intelligence.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body>
    <Script id="talentlens-theme-init" strategy="beforeInteractive">{themeScript}</Script>
    {children}
  </body></html>;
}
