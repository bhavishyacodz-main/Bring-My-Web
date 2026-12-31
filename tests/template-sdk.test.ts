import { describe, it, expect } from "vitest";
import { deflateRawSync } from "node:zlib";
import { sdkExample, sdkPrompt } from "@/features/designs/sdk-prompt";
import { parsePackage, seed, snapshot } from "@/features/designs/package";
import { inspectLayout, missingLayoutField } from "@/features/designs/layout";
import { animationCSS, validateAnimation } from "@/features/designs/sdk-motion";
import { readSDKZip } from "@/features/designs/sdk-zip";
import menu from "@/features/designs/menu.json";

function zip(text: string, method = 0, filename = "template.bmw.json") {
  const name = Buffer.from(filename),
    body = Buffer.from(text),
    compressed = method === 8 ? deflateRawSync(body) : body;
  let crc = 0xffffffff;
  for (const b of body) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const local = Buffer.alloc(30),
    central = Buffer.alloc(46),
    end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(body.length, 22);
  local.writeUInt16LE(name.length, 26);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(body.length, 24);
  central.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12);
  end.writeUInt32LE(30 + name.length + compressed.length, 16);
  return Buffer.concat([local, name, compressed, central, name, end]);
}
describe("Template SDK V1", () => {
  it("validates the exact sample included in the master prompt and roundtrips a draft", () => {
    const spec = parsePackage(structuredClone(sdkExample));
    expect(sdkPrompt).toContain(JSON.stringify(sdkExample));
    const doc = seed(spec);
    const snap = snapshot(doc, spec.base)!;
    const { fields } = inspectLayout(snap.layout!);
    expect(fields.map((f) => f.group)).toEqual([
      "Hero",
      "Hero",
      "Contact",
      "Contact",
    ]);
    expect(fields.some((f) => f.text === "INDEPENDENT STUDIO")).toBe(false);
    expect(missingLayoutField(snap.layout!)).toBe("");
    fields[0].text = "";
    expect(missingLayoutField(snap.layout!)).toContain("Main headline");
    expect(inspectLayout(spec.layout!).fields[0].text).toBe(
      "Make something remarkable.",
    );
  });
  it("renders only validated multi-stage keyframes and honors reduced motion", () => {
    const a = structuredClone(
      sdkExample.layout.children[0].children[1].animation!,
    );
    validateAnimation(a);
    expect(animationCSS("scope-1", a)).toContain(
      "prefers-reduced-motion:no-preference",
    );
    expect(animationCSS("scope-1", a)).toContain(
      "70%{opacity:1;transform:translate(0px,-4px)",
    );
    for (const bad of [
      { ...a, duration: 0 },
      { ...a, iterations: "infinite" },
      { ...a, frames: [{ at: 0, opacity: "0;}" }, { at: 100 }] },
      { ...a, frames: [{ at: 0 }, { at: 100, opacity: 0 }] },
    ])
      expect(() => validateAnimation(bad)).toThrow();
    expect(() => animationCSS("evil;}body", a)).toThrow();
    expect(() =>
      inspectLayout({ tag: "p", text: "x", editable: false, required: true }),
    ).toThrow();
  });
  it("accepts common bakery badge and numbered circle dimensions in catalogue packages", () => {
    const spec = parsePackage({
      ...menu,
      version: 2,
      topic: "food",
      theme: "amber",
      layout: {
        tag: "div",
        children: [
          {
            tag: "header",
            children: [
              {
                tag: "span",
                editable: false,
                text: "CH",
                style: {
                  display: "inline-flex",
                  width: "32px",
                  height: "32px",
                  borderRadius: "999px",
                  alignItems: "center",
                  justifyContent: "center",
                },
              },
              {
                tag: "span",
                text: "Bakery",
                label: "Bakery name",
                required: true,
                group: "Header",
              },
            ],
          },
          {
            tag: "h1",
            text: "Freshly baked",
            animation: {
              duration: 800,
              delay: 80,
              easing: "ease-out",
              frames: [
                { at: 0, y: 28, opacity: 0 },
                { at: 100, y: 0, opacity: 1 },
              ],
            },
          },
          { tag: "cover" },
          { tag: "menu" },
          {
            tag: "span",
            text: "1",
            editable: false,
            style: {
              width: "44px",
              height: "44px",
              minWidth: "32px",
              maxHeight: "48px",
              fontVariant: "tabular-nums",
            },
            responsive: [{ maxWidth: 640, style: { height: "36px" } }],
          },
        ],
      },
    });
    expect(snapshot(seed(spec), spec.base)?.layout).toEqual(spec.layout);
    expect(sdkPrompt).toContain(
      "width, minWidth, maxWidth, height, minHeight, maxHeight",
    );
    expect(() =>
      inspectLayout({
        tag: "p",
        text: "x",
        style: { height: "1px;}body{color:red" },
      }),
    ).toThrow();
  });
  it("reads stored and deflated single-manifest ZIPs and rejects disguised files", async () => {
    const json = JSON.stringify(sdkExample);
    for (const method of [0, 8])
      expect(await readSDKZip(zip(json, method))).toBe(json);
    await expect(
      readSDKZip(zip(json, 0, "../template.json")),
    ).rejects.toThrow();
    await expect(readSDKZip(zip(json, 0, "script.js"))).rejects.toThrow();
    await expect(readSDKZip(zip("x".repeat(262145), 8))).rejects.toThrow();
    const corrupted = zip(json);
    corrupted[50] ^= 1;
    await expect(readSDKZip(corrupted)).rejects.toThrow();
  });
});
