import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ThemeToggleButton } from "@/features/theme/theme-control";
import "@fontsource-variable/dm-sans";
import "./public-pages.css";

export function Brand() {
  return (
    <Link className="lp-brand" href="/" aria-label="BringMyWeb home">
      <span className="ribbon-mark" aria-hidden="true" />
      BringMyWeb
    </Link>
  );
}

export function PublicHeader({ login = false }: { login?: boolean }) {
  return (
    <header className="lp-header">
      <Brand />
      {!login && (
        <nav className="lp-nav-links" aria-label="Main navigation">
          <a href="#home" aria-current="page">
            Home
          </a>
          <a href="#why-us">Features</a>
          <Link href="/pricing">Pricing</Link>
        </nav>
      )}
      <div className="lp-nav-actions">
        <ThemeToggleButton className="lp-theme-toggle" iconOnly />
        {!login && (
          <Link className="lp-signin" href="/login">
            Sign in <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        )}
      </div>
    </header>
  );
}
