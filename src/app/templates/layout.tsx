import "./catalogue.css";
import type { ReactNode } from "react";
import { ThemeControl } from "@/features/theme/theme-control";

export default function PlatformThemeLayout({ children }: { children: ReactNode }) {
  return <>{children}<ThemeControl /></>;
}
