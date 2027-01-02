import type { Block } from "./layout";
import { isSafeCustomerUrl } from "../templates/customer-url";

export function safeDefaultImage(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 500 &&
    /^https:\/\//i.test(value) &&
    isSafeCustomerUrl(value)
  );
}

// A copy has no independent default or asset. Its slot is resolved after layout validation.
export function mappedImage(img: HTMLImageElement): Block {
  const field = img.getAttribute("data-bmw-field");
  const bind = img.getAttribute("data-bmw-bind");
  const id = field ?? bind ?? "";
  if ((field !== null && bind !== null) || !/^[a-z][a-z0-9-]{0,39}$/.test(id) ||
      ["constructor", "prototype"].includes(id))
    throw Error("Use one image field or binding with a lowercase slot name up to 40 letters, digits or hyphens.");
  if (img.matches("[data-bmw-type]:not([data-bmw-type=image]),[data-bmw-required],[data-bmw-maxlength],[data-bmw]"))
    throw Error("Use image type and omit text rules and other slots on an image.");
  const label = img.dataset.bmwLabel || img.alt || id.replaceAll("-", " ");
  if (label.length > 60) throw Error("Shorten the photo label to 60 characters.");
  const src = img.getAttribute("src");
  if (src && !safeDefaultImage(src)) throw Error("Use a public HTTPS photo or omit src to start empty.");
  if (bind) return { tag: "photo", photoRef: bind, label };
  return { tag: "photo", slot: id, label, ...(src ? { defaultImageUrl: src } : {}) };
}
