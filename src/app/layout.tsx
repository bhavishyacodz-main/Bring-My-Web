import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ThemeInitializer } from "@/features/theme/theme-initializer";
import { ThemeControl } from "@/features/theme/theme-control";
import { InAppBrowserPrompt } from "@/features/auth/in-app-browser-prompt";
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
    <html lang="en">
      <body>
        <ThemeInitializer />
        {children}
        <InAppBrowserPrompt />
        <ThemeControl />
      </body>
    </html>
  );
}
