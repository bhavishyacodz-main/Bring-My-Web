import { isSafeCustomerUrl } from "./customer-url";
import React from "react";

/** @param {React.ComponentPropsWithoutRef<"a">} props */
export function CustomerPreviewLink({ href, target, rel, onClick, children, ...props }) {
  const safeHref = typeof href === "string" && href.length > 0 && isSafeCustomerUrl(href) ? href : null;
  if (!safeHref) {
    return <span {...props} aria-disabled="true">{children}</span>;
  }
  return <a {...props} href={safeHref} target={target} rel={target === "_blank" ? "noopener noreferrer" : rel} onClick={onClick}>{children}</a>;
}

