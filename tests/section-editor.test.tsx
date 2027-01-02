import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { sectionFor, SectionEditor } from "@/features/designs/section-editor";
import { changedText } from "@/features/designs/content-check";

it("keeps original field indexes for split and interleaved sections", () => {
  const fields = Array.from({ length: 9 }, (_, i) => ({
    tag: "p",
    text: String(i),
    group: i === 1 ? "Footer" : "Message",
  }));
  expect(sectionFor(fields, 7).active).toBe(1);
  expect(sectionFor(fields, 1).active).toBe(2);
  expect(sectionFor(fields, 99).active).toBe(0);
});
it("only renders the selected section and marks missing required values", () => {
  const fields = [
    { tag: "p", group: "Intro", text: "Previous section text" },
    { tag: "h1", label: "Name", group: "Recipient", text: "", required: true },
  ];
  const html = renderToStaticMarkup(
    <SectionEditor
      fields={fields}
      original={[fields[0], { ...fields[1], text: "Alex" }]}
      selected={1}
      select={() => {}}
      preview={() => {}}
      edit={() => {}}
    />,
  );
  expect(html).not.toContain("Previous section text");
  expect(html).toContain("Restore Name");
  expect(html).toContain("Recipient · 1 missing");
  expect(html).toContain('data-field-index="1"');
  expect(html).toContain('aria-invalid="true"');
});
it("matches opening values by page slug even when labels and indexes repeat", () => {
  const page = (slug: string, text: string) => ({
    slug,
    title: slug,
    fields: [{ tag: "p", label: "Name", text }],
  });
  const home = page("home", "Alex");
  const about = page("about", "Taylor");
  expect(
    changedText([home, page("about", "Updated")], [about, home]),
  ).toMatchObject([{ page: { slug: "about" }, index: 0, before: "Taylor" }]);
  expect(changedText([home, about], [home, about])).toEqual([]);
});
