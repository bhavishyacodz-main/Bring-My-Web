import type { ReactNode } from "react";
import { PublicHeader } from "@/features/marketing/public-header";

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <main className="bmw-login">
      <PublicHeader login />
      {children}
    </main>
  );
}
