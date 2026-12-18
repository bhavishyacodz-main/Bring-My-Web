import React from "react";

export function CustomerPreviewLink({ href, target, rel, children, ...props }) {
  let safeHref;
  if (typeof href === "string") {
    const candidate = href.trim();
    if (/^#sec_[a-z0-9_-]+$/i.test(candidate)) safeHref = candidate;
    else {
      try {
        const url = new URL(candidate);
        if (!url.username && !url.password && ["https:", "mailto:", "tel:"].includes(url.protocol)) safeHref = url.toString();
      } catch {}
    }
  }
  return <a {...props} href={safeHref} target={target} rel={target === "_blank" ? "noopener noreferrer" : rel}>{children}</a>;
}

export function sampleImageFallback() { return undefined; }
export function recoverSampleImage() {
  // No legacy sample asset is assumed: absent customer media stays a labelled placeholder.
}
