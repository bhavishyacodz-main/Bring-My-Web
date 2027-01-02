import type { Metadata, Viewport } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import { ThemeInitializer } from "@/features/theme/theme-initializer";
import "@/styles/bmw-ui.css";
import "./globals.css";
import "@/features/marketing/landing-page.css";
import "@/styles/product-experience.css";
// Preview routes load renderers asynchronously. Keep their scoped SDK styles
// in the initial stylesheet so direct navigation never shows bare controls.
import "@/features/templates/instant/instant.css";
import "@/features/designs/modules.css";
import "@/features/designs/custom.css";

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
  themeColor: "#f8fafc",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <Script src="/theme-bootstrap.js" strategy="beforeInteractive" />
        <ThemeInitializer />{children}
      </body>
    </html>
  );
}
