// Source HTML is adapted locally, never persisted or executed.
export const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
export const MAX_PACKAGE_BYTES = 256 * 1024;
export const MAX_PACKAGE_REQUEST_BYTES = 320 * 1024;
export const MAX_ZIP_BYTES = 384 * 1024;
export const MAX_LAYOUT_NODES = 300;
export const MAX_LAYOUT_FIELDS = 100;
export const MAX_LAYOUT_DEPTH = 16;
export function assertPackageSize(value: unknown) {
  if (
    new TextEncoder().encode(JSON.stringify(value)).byteLength >
    MAX_PACKAGE_BYTES
  )
    throw Error(
      "Template package exceeds 256 KB. Keep images and fonts out of the JSON.",
    );
}
