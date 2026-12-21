import type { Metadata, Viewport } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import { ThemeInitializer } from "@/features/theme/theme-initializer";
import { ThemeControl } from "@/features/theme/theme-control";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "BringMyWeb",
    template: "%s | BringMyWeb",
  },
  description: "Create, manage, and publish your website with BringMyWeb.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b1020",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Script id="bmw-theme-bootstrap" strategy="beforeInteractive">{`(() => { try { const isPublicSite = window.location.pathname.startsWith("/s/"); if (isPublicSite) { delete document.documentElement.dataset.theme; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#ffffff"); return; } const saved = window.localStorage.getItem("bmw-theme"); const system = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; const theme = saved === "dark" || saved === "light" ? saved : system; document.documentElement.dataset.theme = theme; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0b1020" : "#f8fafc"); } catch { if (window.location.pathname.startsWith("/s/")) { delete document.documentElement.dataset.theme; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#ffffff"); } else { try { document.documentElement.dataset.theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch { document.documentElement.dataset.theme = "dark"; } } } })();`}</Script>
        <ThemeInitializer />{children}<ThemeControl />
      </body>
    </html>
  );
}
