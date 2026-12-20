import { isSafeCustomerUrl } from "./customer-url";
import React from "react";

export function CustomerPreviewLink({ href, target, rel, children, ...props }) {
  const safeHref = isSafeCustomerUrl(href) ? href : undefined;
  return <a {...props} href={safeHref} target={target} rel={target === "_blank" ? "noopener noreferrer" : rel}>{children}</a>;
}

