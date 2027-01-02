import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GalleryCard } from "@/app/templates/gallery-card";
import { searchDesign } from "@/features/designs/categories";

function renderCard(price?: number) {
  return renderToStaticMarkup(
    <GalleryCard name="Picnic" topic="food" href="/templates/picnic?q=menu"
      sharePath="/templates/picnic" traits={["Orders"]} price={price} duration="3 days"
      cover={<a href="#menu">Menu</a>}>
      <button>Edit free</button>
    </GalleryCard>
  );
}

describe("template marketplace", () => {
  it("keeps interactive previews outside the card link and names each action", () => {
    const html = renderCard(29);
    expect(html.indexOf("</a>")).toBeLessThan(html.indexOf('aria-label="Preview Picnic"'));
    expect(html).toContain('href="/templates/picnic?q=menu"');
    expect(html).toContain('aria-label="Copy template link for Picnic"');
    expect(html).not.toContain("<details");
    expect(html).toContain('<div class="market-actions"><button>Edit free</button></div>');
    expect(html).toContain("From ₹29");
    expect(html).toContain("3 days");
  });

  it("does not invent a price when plans are unavailable", () => {
    expect(renderCard()).toContain("Pricing unavailable");
    expect(renderCard()).not.toContain("₹");
  });

  it("matches common customer requests by purpose", () => {
    expect(searchDesign("registration", "competition registration form", [])).toBe(true);
    expect(searchDesign("food", "bar code menu", [])).toBe(true);
    expect(searchDesign("celebrations", "birthday for my gf", [])).toBe(true);
  });
});
