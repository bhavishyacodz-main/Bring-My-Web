import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HtmlPreview } from "@/features/designs/html-preview";
import {
  previewDocument,
  previewProblem,
  readPreviewEvent,
  sourceLine,
} from "@/features/designs/preview-document";

it("keeps HTML out of the rendered page until the owner starts a preview", () => {
  const text = renderToStaticMarkup(
    <HtmlPreview
      source="<script>privateExample()</script>"
      converted={false}
    />,
  );
  expect(text).toContain("Run HTML preview");
  expect(text).not.toContain("<iframe");
  expect(text).not.toContain("privateExample");
});
it("installs restrictive directives before HTML without changing its line count", () => {
  const source =
    "<!DOCTYPE html>\n<script>myDemo()</script>\n<canvas></canvas>";
  const output = previewDocument(source);
  expect(output.split("\n")).toHaveLength(3);
  for (const rule of [
    "default-src 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "worker-src 'none'",
  ]) {
    expect(output.indexOf(rule)).toBeGreaterThan(0);
    expect(output.indexOf(rule)).toBeLessThan(output.indexOf("myDemo()"));
  }
});
it("rejects incomplete framework shells and oversized UTF-8 documents", () => {
  expect(
    previewProblem(
      '<script src="/_next/static/chunks/demo.js"></script>self.__next_f',
    ),
  ).toContain("Next.js");
  expect(previewProblem("<p>" + "😄".repeat(1400000))).toContain("5 MB");
  expect(() => previewDocument("{}")).toThrow();
});
it("only accepts small typed status messages", () => {
  expect(readPreviewEvent("bmw-preview:error:7:")?.text).toBe(
    "JavaScript error · line 7",
  );
  for (const value of [
    {},
    null,
    "bmw-preview:save:0:",
    "bmw-preview:error:1:<img>",
    "x".repeat(200),
  ])
    expect(readPreviewEvent(value)).toBeUndefined();
});
it("locates original lines in fenced HTML with CRLF", () => {
  const raw =
    "  ```html\r\n<h1>Example</h1>\r\n<script>example()</script>\r\n```";
  const range = sourceLine(raw, 2)!;
  expect(raw.replace(/\r/g, "").slice(...range)).toBe(
    "<script>example()</script>",
  );
  expect(sourceLine(raw, 3)).toBeUndefined();
});
