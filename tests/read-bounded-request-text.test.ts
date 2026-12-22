import { describe, expect, it } from "vitest";
import { readBoundedRequestBytes, readBoundedRequestText } from "@/lib/security/read-bounded-request-text";

function streamRequest(stream: ReadableStream<Uint8Array>, signal?: AbortSignal): Request {
  return new Request("https://example.test/api", {
    method: "POST",
    body: stream,
    signal,
    duplex: "half",
  } as RequestInit);
}

describe("readBoundedRequestText", () => {
  it("reads a bounded UTF-8 request body", async () => {
    const request = new Request("https://example.test/api", { method: "POST", body: "hello" });
    await expect(readBoundedRequestText(request, 10)).resolves.toEqual({ ok: true, text: "hello" });
  });


  it("preserves binary upload bytes without UTF-8 decoding", async () => {
    const bytes = new Uint8Array([0, 255, 128, 1]);
    const request = streamRequest(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }));
    await expect(readBoundedRequestBytes(request, 10)).resolves.toMatchObject({
      ok: true,
      bytes,
    });
  });

  it("rejects a streamed body that exceeds its byte limit", async () => {
    const request = new Request("https://example.test/api", { method: "POST", body: "123456" });
    await expect(readBoundedRequestText(request, 5)).resolves.toEqual({ ok: false, status: 413 });
  });

  it("returns 408 when the sender never completes the body", async () => {
    const stream = new ReadableStream<Uint8Array>({ start() {} });
    const request = streamRequest(stream);
    await expect(readBoundedRequestText(request, 100, 5)).resolves.toEqual({ ok: false, status: 408 });
  });

  it("returns 400 when the request is aborted during body reading", async () => {
    const controller = new AbortController();
    const stream = new ReadableStream<Uint8Array>({ start() {} });
    const request = streamRequest(stream, controller.signal);
    const result = readBoundedRequestText(request, 100, 1000);
    controller.abort();
    await expect(result).resolves.toEqual({ ok: false, status: 400 });
  });
});
