// A deliberately narrow, bounded ZIP envelope. The package itself remains JSON.
// No extraction to disk, arbitrary paths, code files or unbounded decompression.
import {MAX_ZIP_BYTES,MAX_PACKAGE_BYTES as MAX_JSON_BYTES} from "./limits";
export {MAX_ZIP_BYTES} from "./limits";
const fail = () => {
  throw Error(
    "ZIP must contain exactly one template.bmw.json (or template.json) under 256 KB, without encryption or other files.",
  );
};
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export async function readSDKZip(bytes: Uint8Array): Promise<string> {
  if (bytes.length < 98 || bytes.length > MAX_ZIP_BYTES) return fail();
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (n: number) => dv.getUint16(n, true);
  const u32 = (n: number) => dv.getUint32(n, true);
  // Exactly one standard central-directory entry; no split archives or archive comments.
  const end = bytes.length - 22;
  if (
    u32(end) !== 0x06054b50 ||
    u16(end + 4) ||
    u16(end + 6) ||
    u16(end + 8) !== 1 ||
    u16(end + 10) !== 1 ||
    u16(end + 20)
  )
    return fail();
  const size = u32(end + 12),
    central = u32(end + 16);
  if (
    central < 30 ||
    central > end - 46 ||
    size < 46 ||
    central + size !== end ||
    u32(central) !== 0x02014b50
  )
    return fail();
  const flags = u16(central + 8),
    method = u16(central + 10),
    crc = u32(central + 16),
    compressed = u32(central + 20),
    uncompressed = u32(central + 24);
  const nameLength = u16(central + 28),
    extra = u16(central + 30),
    comment = u16(central + 32);
  if (
    flags & ~0x800 ||
    ![0, 8].includes(method) ||
    !uncompressed ||
    uncompressed > MAX_JSON_BYTES ||
    compressed > MAX_ZIP_BYTES ||
    u16(central + 34) ||
    u32(central + 42) ||
    46 + nameLength + extra + comment !== size
  )
    return fail();
  const decode = new TextDecoder("utf-8", { fatal: true });
  const name = decode.decode(
    bytes.slice(central + 46, central + 46 + nameLength),
  );
  if (!["template.json", "template.bmw.json"].includes(name)) return fail();
  if (
    u32(0) !== 0x04034b50 ||
    u16(6) !== flags ||
    u16(8) !== method ||
    u32(14) !== crc ||
    u32(18) !== compressed ||
    u32(22) !== uncompressed ||
    u16(26) !== nameLength
  )
    return fail();
  const start = 30 + nameLength + u16(28);
  if (
    start + compressed !== central ||
    decode.decode(bytes.slice(30, 30 + nameLength)) !== name
  )
    return fail();
  const body = bytes.slice(start, central);
  let output: Uint8Array;
  if (method === 0) output = body;
  else {
    const reader = new Blob([body])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"))
      .getReader();
    const result = new Uint8Array(uncompressed);
    let offset = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > uncompressed) {
          await reader.cancel();
          return fail();
        }
        result.set(value, offset);
        offset += value.length;
      }
    } finally {
      reader.releaseLock();
    }
    if (offset !== uncompressed) return fail();
    output = result;
  }
  if (output.length !== uncompressed || crc32(output) !== crc) return fail();
  return decode.decode(output);
}
