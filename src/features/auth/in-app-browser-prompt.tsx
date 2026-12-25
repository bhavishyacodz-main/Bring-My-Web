"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import styles from "./in-app-browser-prompt.module.css";
import { detectInAppBrowser, isBringMyWebAppPath, type InAppBrowser } from "./in-app-browser";

type PromptRequest = CustomEvent<{ onContinue?: () => void }>;

const DISMISSED_KEY = "bringmyweb:in-app-browser-prompt-dismissed";

export function InAppBrowserPrompt() {
  const pathname = usePathname();
  const [browser, setBrowser] = useState<InAppBrowser | null>(null);
  const [open, setOpen] = useState(false);
  const [onContinue, setOnContinue] = useState<(() => void) | null>(null);
  const [copyLabel, setCopyLabel] = useState("Copy website link");

  useEffect(() => {
    const detected = detectInAppBrowser(window.navigator.userAgent);
    if (!detected || !isBringMyWebAppPath(pathname)) return;

    setBrowser(detected);
    try {
      if (window.sessionStorage.getItem(DISMISSED_KEY) !== "1") setOpen(true);
    } catch {
      setOpen(true);
    }
  }, [pathname]);

  useEffect(() => {
    const handleRequest = (event: Event) => {
      const request = event as PromptRequest;
      setOnContinue(() => request.detail?.onContinue ?? null);
      setOpen(true);
    };

    window.addEventListener("bringmyweb:request-browser-prompt", handleRequest);
    return () => window.removeEventListener("bringmyweb:request-browser-prompt", handleRequest);
  }, []);

  if (!browser || !open || !isBringMyWebAppPath(pathname)) return null;

  const appName = browser.app === "instagram" ? "Instagram" : "Facebook";
  const isAndroid = browser.platform === "android";
  const isIos = browser.platform === "ios";

  function dismiss(continueAction = false) {
    setOpen(false);
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // The prompt remains dismissible even when storage is unavailable.
    }
    if (continueAction) onContinue?.();
    setOnContinue(null);
  }

  function getCurrentUrl() {
    return window.location.href;
  }

  async function copyLink() {
    const currentUrl = getCurrentUrl();
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopyLabel("Link copied");
    } catch {
      window.prompt("Copy your BringMyWeb link:", currentUrl);
      setCopyLabel("Copy link using your browser menu");
    }
  }

  function openExternalBrowser() {
    const currentUrl = getCurrentUrl();
    if (isAndroid) {
      const url = new URL(currentUrl);
      const fallback = encodeURIComponent(currentUrl);
      window.location.href = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
      return;
    }

    // iOS does not provide a reliable website API for forcing Safari from an embedded browser.
    void copyLink();
  }

  return (
    <div className={styles.backdrop} role="presentation">
      <section
        aria-labelledby="in-app-browser-title"
        aria-modal="true"
        className={styles.dialog}
        role="dialog"
      >
        <div className={styles.brandMark} aria-hidden="true">B</div>
        <p className={styles.eyebrow}>BringMyWeb</p>
        <h2 id="in-app-browser-title">Your business. Your website.</h2>
        <p className={styles.description}>
          You opened this page inside {appName}. For a smoother sign-in and website editing experience,
          open BringMyWeb in your browser.
        </p>

        <button className={styles.primaryButton} onClick={openExternalBrowser} type="button">
          {isIos ? "Copy link for Safari" : "Open in browser"}
        </button>
        <button className={styles.secondaryButton} onClick={copyLink} type="button">
          {copyLabel}
        </button>

        <div className={styles.instructions}>
          {isAndroid ? (
            <p>If Chrome does not open, use the {appName} menu (⋯) and choose <strong>Open in external browser</strong>.</p>
          ) : isIos ? (
            <p>Use the {appName} menu (⋯) and choose <strong>Open in browser</strong> or <strong>Open in Safari</strong>. You can also paste the copied link into Safari.</p>
          ) : (
            <p>Use the {appName} menu and choose <strong>Open in browser</strong>.</p>
          )}
        </div>

        <button className={styles.continueButton} onClick={() => dismiss(true)} type="button">
          Continue browsing here
        </button>
        <button className={styles.closeButton} aria-label="Close browser recommendation" onClick={() => dismiss(false)} type="button">
          ×
        </button>
      </section>
    </div>
  );
}
