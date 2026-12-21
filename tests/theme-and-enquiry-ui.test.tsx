import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pathname } = vi.hoisted(() => ({ pathname: { value: "/dashboard" } }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

import { ThemeControl } from "@/features/theme/theme-control";
import UniversalFormSection from "@/features/templates/packages/skillbridge-education/v1/UniversalFormSection.jsx";

describe("platform theme control", () => {
  beforeEach(() => { pathname.value = "/dashboard"; });

  it("renders on platform routes", () => {
    const html = renderToStaticMarkup(<ThemeControl />);
    expect(html).toContain("Dark mode");
    expect(html).toContain("aria-pressed");
  });

  it("does not render on public customer website routes", () => {
    pathname.value = "/s/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(renderToStaticMarkup(<ThemeControl />)).toBe("");
  });
});

describe("published SkillBridge universal enquiry form", () => {
  it("renders a required contact-consent acknowledgement", () => {
    const html = renderToStaticMarkup(
      <UniversalFormSection
        section={{ id: "enquiry", props: {} }}
        preview={false}
        onSubmitUnifiedForm={vi.fn()}
      />,
    );
    expect(html).toContain('name="consent"');
    expect(html).toContain("required");
    expect(html).toContain("website owner may use these details to respond");
    expect(html).not.toContain("Message delivery is not configured");
  });
});
