import { isSafeCustomerUrl } from "./customer-url.ts";
import React from "react";

export function CustomerPreviewLink({ href, target, rel, children, ...props }) {
  const safeHref = isSafeCustomerUrl(href) ? href : undefined;
  return <a {...props} href={safeHref} target={target} rel={target === "_blank" ? "noopener noreferrer" : rel}>{children}</a>;
}

export function sampleImageFallback() { return undefined; }
export function recoverSampleImage() {
  // No legacy sample asset is assumed: absent customer media stays a labelled placeholder.
}
