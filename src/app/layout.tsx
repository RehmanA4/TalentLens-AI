import type { Metadata } from "next";
import { themeScript } from "@/components/layout/theme-init";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "TalentLens AI", template: "%s | TalentLens AI" },
  description: "Evidence-driven recruitment intelligence.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head><body>{children}</body></html>;
}
