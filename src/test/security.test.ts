import { describe, expect, it, vi } from "vitest";
import { isSameOriginRequest, sanitizeInline } from "@/lib/domain/chat";
import { getServerConfig } from "@/lib/env.server";
import { logger, redactSensitive, registerLogSink } from "@/lib/logger";
import { applySecurityHeaders, CONTENT_SECURITY_POLICY } from "@/lib/security/headers";

describe("Security headers & CSP", () => {
  it("applies standard hardening headers and CSP on HTML responses", () => {
    const res = applySecurityHeaders(
      new Response("<html></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    );
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(res.headers.get("content-security-policy")).toBe(CONTENT_SECURITY_POLICY);
  });

  it("omits CSP on non-HTML JSON responses while keeping base headers", () => {
    const res = applySecurityHeaders(
      new Response("{}", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("content-security-policy")).toBeNull();
  });
});

describe("Environment validation", () => {
  it("reports aiConfigured=false when LOVABLE_API_KEY is absent or blank", () => {
    expect(getServerConfig({ NODE_ENV: "production" }).aiConfigured).toBe(false);
    expect(getServerConfig({ LOVABLE_API_KEY: "   ", NODE_ENV: "test" }).aiConfigured).toBe(false);
  });

  it("reports aiConfigured=true when LOVABLE_API_KEY is set", () => {
    const cfg = getServerConfig({ LOVABLE_API_KEY: "sk-test-1234", NODE_ENV: "production" });
    expect(cfg.aiConfigured).toBe(true);
    expect(cfg.nodeEnv).toBe("production");
  });
});

describe("Structured logger & redaction", () => {
  it("redacts secret-like keys recursively", () => {
    const out = redactSensitive({
      route: "/api/chat",
      LOVABLE_API_KEY: "secret-value",
      nested: { authToken: "abc", safe: 42 },
    }) as Record<string, unknown>;
    expect(out["LOVABLE_API_KEY"]).toBe("[REDACTED]");
    expect((out["nested"] as Record<string, unknown>)["authToken"]).toBe("[REDACTED]");
    expect((out["nested"] as Record<string, unknown>)["safe"]).toBe(42);
  });

  it("notifies registered sinks, handles info/warn/error/arrays/Errors, and isolates sink errors", () => {
    const events: string[] = [];
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const unsub1 = registerLogSink((rec) => events.push(`${rec.level}:${rec.event}`));
    const unsub2 = registerLogSink(() => {
      throw new Error("sink failed");
    });

    try {
      logger.info("info_event", { items: ["a", { secret: "x" }], err: new Error("boom") });
      logger.warn("warn_event");
      logger.error("err_event");
      logger.security("test_event", { token: "hidden" });
      expect(events).toEqual([
        "info:info_event",
        "warn:warn_event",
        "error:err_event",
        "security:test_event",
      ]);
      expect(redactSensitive(Symbol("sym"))).toContain("Symbol");
    } finally {
      unsub1();
      unsub2();
      infoSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});

describe("Prompt-injection sanitization & origin checks", () => {
  it("strips control characters, angle brackets, backticks, and triple quotes", () => {
    const dirty = 'Delhi\u0000\n\r"""<script>alert(1)</script>`';
    const clean = sanitizeInline(dirty);
    expect(clean).not.toContain("\n");
    expect(clean).not.toContain('"""');
    expect(clean).not.toContain("<");
    expect(clean).not.toContain("`");
  });

  it("handles comma-separated x-forwarded-host and rejects invalid schemes", () => {
    expect(
      isSameOriginRequest(
        new Headers({
          origin: "https://app.example.com",
          "x-forwarded-host": "app.example.com, proxy.internal",
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Headers({
          origin: "javascript://app.example.com",
          host: "app.example.com",
        }),
      ),
    ).toBe(false);
  });
});
