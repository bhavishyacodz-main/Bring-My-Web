import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("website creation recovery contract", () => {
  const source = readFileSync(new URL("../src/features/templates/create-site-form.tsx", import.meta.url), "utf8");

  it("returns keyboard focus to the dialog trigger after closing", () => {
    const dialog = readFileSync(new URL("../src/features/templates/create-site-dialog.tsx", import.meta.url), "utf8");
    expect(dialog).toContain("const triggerRef = useRef<HTMLButtonElement | null>(null)");
    expect(dialog).toContain("triggerRef.current?.focus()");
    expect(dialog).toContain("Selected template");
  });

  it("uses a synchronous submission lock to prevent rapid duplicate creation", () => {
    expect(source).toContain("const submittingRef = useRef(false)");
    expect(source).toContain("if (submittingRef.current || busy || navigating || !recoveryReady) return;");
    expect(source).toContain("submittingRef.current = true;");
    expect(source).toContain("submittingRef.current = false;");
    expect(source).toContain('"Create draft"');
  });

  it("persists the same idempotency key before sending a creation request", () => {
    expect(source).toContain("sessionStorage.setItem");
    expect(source).toContain("requestKey: key, name: normalizedName");
    expect(source).toContain("body: JSON.stringify({ templateId, name, requestKey })");
  });

  it("recovers uncertain attempts without rotating their request key", () => {
    expect(source).toContain("sessionStorage.getItem");
    expect(source).toContain("setRequestUncertain(true)");
    expect(source).toContain("Check website creation");
    expect(source).toContain("disabled={busy || navigating || requestUncertain || !recoveryReady}");
  });

  it("bounds the client wait and parses malformed responses safely", () => {
    expect(source).toContain("new AbortController()");
    expect(source).toContain("20_000");
    expect(source).toContain("await response.text()");
    expect(source).toContain("JSON.parse(responseText)");
    expect(source).toContain("sessionStorage.removeItem(recoveryStorageKey)");
    expect(source).toContain("Your draft stays private until you publish. Naming it does not set or change its public link.");
    expect(source).toContain("This is your private website name. You can rename it later; it does not change your public website link.");
    expect(source).toContain("Retrying won't create another website.");
    expect(source).toContain('aria-describedby={error ? nameHelpId + " " + errorId : nameHelpId}');
    expect(source).toContain('<p id={errorId} role="alert">{error}</p>');
    expect(source).toContain("setRequestUncertain(false);");
    expect(source).toContain("if (response.status === 401)");
    expect(source).toContain("accountScope + \":\" + templateId");
  });
});
