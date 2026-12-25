export const TEMPLATE_PREVIEW_DEVICE_WIDTHS = {
  desktop: 1200,
  tablet: 768,
  mobile: 390,
} as const;

export const TEMPLATE_PREVIEW_AUTO_MOBILE_BREAKPOINT = 760;

export type TemplatePreviewViewport = keyof typeof TEMPLATE_PREVIEW_DEVICE_WIDTHS;
