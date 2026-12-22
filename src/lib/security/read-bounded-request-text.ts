export type BoundedRequestBytes =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; status: 400 | 408 | 413 };

export type BoundedRequestText =
  | { ok: true; text: string }
  | { ok: false; status: 400 | 408 | 413 };

export async function readBoundedRequestBytes(
  request: Request,
  maxBytes: number,
  timeoutMs = 10_000,
): Promise<BoundedRequestBytes> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
      !Number.isFinite(timeoutMs) || timeoutMs < 1) {
    return { ok: false, status: 400 };
  }
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return { ok: false, status: 400 };
    if (Number(contentLength) > maxBytes) return { ok: false, status: 413 };
  }
  if (!request.body) return { ok: false, status: 400 };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let timedOut = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let abortHandler: (() => void) | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      timedOut = true;
      void reader.cancel().catch(() => undefined);
      reject(new Error("REQUEST_BODY_TIMEOUT"));
    }, timeoutMs);
  });
  const abortPromise = new Promise<never>((_resolve, reject) => {
    abortHandler = () => {
      void reader.cancel().catch(() => undefined);
      reject(new Error("REQUEST_BODY_ABORTED"));
    };
    if (request.signal.aborted) abortHandler();
    else request.signal.addEventListener("abort", abortHandler, { once: true });
  });

  try {
    while (true) {
      const { done, value } = await Promise.race([
        reader.read(),
        timeoutPromise,
        abortPromise,
      ]);
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        void reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes: combined };
  } catch {
    return { ok: false, status: timedOut ? 408 : 400 };
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    if (abortHandler) request.signal.removeEventListener("abort", abortHandler);
    try { reader.releaseLock(); } catch { /* stream was already cancelled */ }
  }
}

export async function readBoundedRequestText(
  request: Request,
  maxBytes: number,
  timeoutMs = 10_000,
): Promise<BoundedRequestText> {
  const result = await readBoundedRequestBytes(request, maxBytes, timeoutMs);
  if (!result.ok) return result;
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(result.bytes) };
  } catch {
    return { ok: false, status: 400 };
  }
}
