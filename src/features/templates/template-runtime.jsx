import { isSafeCustomerUrl } from "./customer-url";
import React from "react";

export function CustomerPreviewLink({ href, target = undefined, rel = undefined, onClick = undefined, children, ...props }) {
  const safeHref = typeof href === "string" && href.length > 0 && isSafeCustomerUrl(href) ? href : null;
  if (!safeHref) {
    return <span {...props} aria-disabled="true">{children}</span>;
  }
  return <a {...props} href={safeHref} target={target} rel={target === "_blank" ? "noopener noreferrer" : rel} onClick={onClick}>{children}</a>;
}

