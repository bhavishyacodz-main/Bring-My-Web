"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
    theme: "auto";
  }) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window { turnstile?: TurnstileApi; }
}

export function TurnstileCaptcha({ siteKey, onVerify }: { siteKey: string; onVerify: (token: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onVerifyRef = useRef(onVerify);
  const [status, setStatus] = useState("Loading security check…");

  useEffect(() => { onVerifyRef.current = onVerify; }, [onVerify]);

  const renderWidget = useCallback(() => {
    const api = window.turnstile;
    const container = containerRef.current;
    if (!api || !container || widgetIdRef.current) {
      if (!api) setStatus("Security check is still loading. Please wait.");
      return;
    }
    try {
      widgetIdRef.current = api.render(container, {
        sitekey: siteKey,
        theme: "auto",
        callback: (token) => { onVerifyRef.current(token); setStatus("Security check complete."); },
        "expired-callback": () => { onVerifyRef.current(""); setStatus("Verification expired. Complete the check again."); },
        "error-callback": () => { onVerifyRef.current(""); setStatus("Security check couldn't load. Check your connection and retry."); },
      });
      setStatus("Complete the security check.");
    } catch {
      setStatus("Security check couldn't start. Refresh the page and try again.");
    }
  }, [siteKey]);

  useEffect(() => () => {
    if (widgetIdRef.current && window.turnstile) {
      window.turnstile.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    }
  }, []);

  return (
    <div className="auth-captcha" aria-label="Security verification">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={renderWidget}
        onError={() => { onVerifyRef.current(""); setStatus("Security check couldn't load. Check your connection and refresh."); }}
      />
      <p className="field-hint" role="status" aria-live="polite">{status}</p>
      <div ref={containerRef} />
    </div>
  );
}
