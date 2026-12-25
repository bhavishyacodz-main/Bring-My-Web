export const TEMPLATE_PREVIEW_DEVICE_WIDTHS = {
  desktop: 1200,
  tablet: 768,
  mobile: 390,
} as const;

export const TEMPLATE_PREVIEW_AUTO_MOBILE_BREAKPOINT = 760;

export const TEMPLATE_PREVIEW_DEVICE_HEIGHTS = {
  desktop: 900,
  tablet: 1024,
  mobile: 844,
} as const;

export type TemplatePreviewViewport = keyof typeof TEMPLATE_PREVIEW_DEVICE_WIDTHS;
