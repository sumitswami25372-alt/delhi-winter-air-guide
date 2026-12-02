import { describe, expect, it, vi } from "vitest";
import { fetchJsonWithRetry } from "@/lib/http/fetch-json";

describe("fetchJsonWithRetry", () => {
  it("returns parsed JSON on immediate 200 response", async () => {
    const mockFetch = vi.fn(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const data = await fetchJsonWithRetry("https://example.test/air", {
      fetchFn: mockFetch as unknown as typeof fetch,
      baseDelayMs: 1,
    });
    expect(data).toEqual({ ok: true });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("retries transient 503 errors and succeeds when upstream recovers", async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls++;
      if (calls < 2) return new Response("unavailable", { status: 503 });
      return new Response(JSON.stringify({ recovered: true }), { status: 200 });
    });
    const data = await fetchJsonWithRetry("https://example.test/air", {
      fetchFn: mockFetch as unknown as typeof fetch,
      maxRetries: 2,
      baseDelayMs: 1,
    });
    expect(data).toEqual({ recovered: true });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("does NOT retry non-transient 400 client errors", async () => {
    const mockFetch = vi.fn(async () => new Response("bad request", { status: 400 }));
    await expect(
      fetchJsonWithRetry("https://example.test/air", {
        fetchFn: mockFetch as unknown as typeof fetch,
        maxRetries: 2,
        baseDelayMs: 1,
      }),
    ).rejects.toThrow("400");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("throws after exhausting retries on persistent network errors", async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error("network timeout");
    });
    await expect(
      fetchJsonWithRetry("https://example.test/air", {
        fetchFn: mockFetch as unknown as typeof fetch,
        maxRetries: 1,
        baseDelayMs: 1,
      }),
    ).rejects.toThrow("network timeout");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
