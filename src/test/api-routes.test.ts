import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE } from "@/lib/domain/profile";
import { handleChatPost } from "@/routes/api/chat";
import { handleHealthGet } from "@/routes/api/health";

vi.mock("@lovable.dev/ai-gateway", () => {
  class GatewayError extends Error {}
  class PaymentRequiredError extends GatewayError {}
  class RateLimitError extends GatewayError {}
  return {
    GatewayError,
    PaymentRequiredError,
    RateLimitError,
    streamResponse: vi.fn(async () => ({
      async *[Symbol.asyncIterator]() {
        yield { type: "response.output_text.delta", delta: "Stay indoors today." };
      },
    })),
  };
});

function makeChatRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://delhi-winter-air-guide.vercel.app/api/chat", {
    method: "POST",
    headers: {
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
      "cf-connecting-ip": "203.0.113.10",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("GET /api/health", () => {
  it("returns 200 OK with security headers and no secret values", async () => {
    const prev = process.env["LOVABLE_API_KEY"];
    process.env["LOVABLE_API_KEY"] = "secret-value-never-exposed";
    try {
      const res = handleHealthGet();
      expect(res.status).toBe(200);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const text = await res.text();
      expect(text).not.toContain("secret-value-never-exposed");
      const json = JSON.parse(text) as { status: string; checks: { aiConfigured: boolean } };
      expect(json.status).toBe("ok");
      expect(json.checks.aiConfigured).toBe(true);
    } finally {
      if (prev === undefined) delete process.env["LOVABLE_API_KEY"];
      else process.env["LOVABLE_API_KEY"] = prev;
    }
  });
});

describe("POST /api/chat", () => {
  const validPayload = {
    messages: [{ role: "user", content: "Is it safe to walk?" }],
    profile: DEFAULT_PROFILE,
    air: null,
  };

  beforeEach(() => {
    process.env["LOVABLE_API_KEY"] = "test-key-present";
  });

  it("rejects cross-site requests with 403", async () => {
    const res = await handleChatPost(
      makeChatRequest(validPayload, { "sec-fetch-site": "cross-site" }),
    );
    expect(res.status).toBe(403);
  });

  it("rejects non-JSON Content-Type with 415", async () => {
    const res = await handleChatPost(
      makeChatRequest(validPayload, { "content-type": "text/plain" }),
    );
    expect(res.status).toBe(415);
  });

  it("rejects oversized Content-Length header early with 413", async () => {
    const res = await handleChatPost(
      makeChatRequest(validPayload, { "content-length": String(70_000) }),
    );
    expect(res.status).toBe(413);
  });

  it("rejects oversized body (> 64KB) with 413", async () => {
    const huge = JSON.stringify({
      ...validPayload,
      messages: [{ role: "user", content: "x".repeat(70_000) }],
    });
    const res = await handleChatPost(makeChatRequest(huge));
    expect(res.status).toBe(413);
  });

  it("rejects malformed JSON with 400", async () => {
    const res = await handleChatPost(makeChatRequest("{bad-json"));
    expect(res.status).toBe(400);
  });

  it("rejects invalid request schema with 400", async () => {
    const res = await handleChatPost(makeChatRequest({ messages: [] }));
    expect(res.status).toBe(400);
  });

  it("returns 503 when LOVABLE_API_KEY is missing", async () => {
    delete process.env["LOVABLE_API_KEY"];
    const res = await handleChatPost(makeChatRequest(validPayload));
    expect(res.status).toBe(503);
  });

  it("streams NDJSON delta and done lines for valid requests", async () => {
    const res = await handleChatPost(
      makeChatRequest(validPayload, { "cf-connecting-ip": "198.51.100.7" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    expect(res.headers.get("x-ratelimit-limit")).toBe("20");
    const text = await res.text();
    expect(text).toContain('"t":"delta"');
    expect(text).toContain("Stay indoors today.");
    expect(text).toContain('"t":"done"');
  });

  it("enforces per-IP rate limiting with 429 and Retry-After header", async () => {
    const ip = "198.51.100.99";
    for (let i = 0; i < 20; i++) {
      const ok = await handleChatPost(makeChatRequest(validPayload, { "cf-connecting-ip": ip }));
      expect(ok.status).toBe(200);
    }
    const blocked = await handleChatPost(makeChatRequest(validPayload, { "cf-connecting-ip": ip }));
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(blocked.headers.get("x-ratelimit-remaining")).toBe("0");
  });
});
