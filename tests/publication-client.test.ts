import { afterEach, describe, expect, it, vi } from "vitest";
import { requestPublicationJson } from "@/features/templates/publication-controls";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("publication response handling", () => {
  it("returns parsed data together with the HTTP response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 201 }),
    ));
    const result = await requestPublicationJson<{ ok: boolean }>("/api/publications", { method: "POST" });
    expect(result.response.status).toBe(201);
    expect(result.data).toEqual({ ok: true });
  });

  it("rejects malformed JSON rather than accepting an empty success payload", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not-json", { status: 201 })));
    await expect(requestPublicationJson("/api/publications", { method: "POST" }))
      .rejects.toThrow(/invalid response/i);
  });

  it("keeps the deadline active while parsing a response body", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockImplementation((_input, init) => Promise.resolve({
      status: 201,
      json: () => new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          const error = new Error("body aborted");
          error.name = "AbortError";
          reject(error);
        });
      }),
    })));
    const pending = requestPublicationJson("/api/publications", {}, 25);
    const rejection = expect(pending).rejects.toThrow(/timed out/i);
    await vi.advanceTimersByTimeAsync(25);
    await rejection;
  });
});
