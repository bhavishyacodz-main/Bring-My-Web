/**
 * Preview adapter for template package renderers.
 *
 * Sample-content decoration is intentionally non-destructive: this adapter
 * keeps the saved document and its resolved private asset URLs unchanged.
 * The editor can render real uploaded assets without requiring a second
 * synthetic content package at build time.
 */
export function buildSamplePreview(_packageId, document, assetUrls, _showSampleImages = false) {
  return {
    document,
    assetUrls: assetUrls || {},
  };
}
