import { describe, expect, it, vi } from "vitest";
import { parseNdjson, streamChat } from "@/lib/chat-client";
import { DEFAULT_PROFILE } from "@/lib/domain/profile";

// ---------------------------------------------------------------------------
// parseNdjson
// ---------------------------------------------------------------------------
describe("parseNdjson", () => {
  it("parses a single complete line", () => {
    const { lines, rest } = parseNdjson(`{"t":"delta","v":"Hello"}\n`);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual({ t: "delta", v: "Hello" });
    expect(rest).toBe("");
  });

  it("returns partial last line as rest", () => {
    const { lines, rest } = parseNdjson(`{"t":"delta","v":"Hello"}\n{"t":"del`);
    expect(lines).toHaveLength(1);
    expect(rest).toBe(`{"t":"del`);
  });

  it("parses multiple complete lines", () => {
    const input = [
      `{"t":"delta","v":"Hello"}`,
      `{"t":"delta","v":" world"}`,
      `{"t":"done"}`,
      "",
    ].join("\n");
    const { lines } = parseNdjson(input);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual({ t: "delta", v: "Hello" });
    expect(lines[2]).toEqual({ t: "done" });
  });

  it("skips empty/whitespace-only lines", () => {
    const { lines } = parseNdjson(`\n\n{"t":"done"}\n`);
    expect(lines).toHaveLength(1);
  });

  it("skips malformed JSON without throwing", () => {
    const { lines } = parseNdjson(`not-json\n{"t":"done"}\n`);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual({ t: "done" });
  });

  it("returns empty lines and empty rest for empty input", () => {
    const { lines, rest } = parseNdjson("");
    expect(lines).toHaveLength(0);
    expect(rest).toBe("");
  });

  it("handles delta with empty string value", () => {
    const { lines } = parseNdjson(`{"t":"delta","v":""}\n`);
    expect(lines[0]).toEqual({ t: "delta", v: "" });
  });

  it("handles error line type", () => {
    const { lines } = parseNdjson(`{"t":"error","message":"Rate limit exceeded"}\n`);
    expect(lines[0]).toEqual({ t: "error", message: "Rate limit exceeded" });
  });
});

// ---------------------------------------------------------------------------
// streamChat
// ---------------------------------------------------------------------------
describe("streamChat", () => {
  const sampleBody = {
    messages: [{ role: "user" as const, content: "Hello" }],
    profile: DEFAULT_PROFILE,
    air: null,
  };

  it("streams delta chunks from NDJSON response", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"t":"delta","v":"Hello "}\n'));
        controller.enqueue(encoder.encode('{"t":"delta","v":"world"}\n{"t":"done"}\n'));
        controller.close();
      },
    });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(stream, { status: 200 }));
    try {
      const chunks: string[] = [];
      await streamChat(sampleBody, (t) => chunks.push(t), new AbortController().signal);
      expect(chunks.join("")).toBe("Hello world");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("throws server error message on non-OK response", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Too many requests" }), { status: 429 }),
      );
    try {
      await expect(streamChat(sampleBody, () => {}, new AbortController().signal)).rejects.toThrow(
        "Too many requests",
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("throws when stream emits an error line", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"t":"error","message":"Gateway busy"}\n'));
        controller.close();
      },
    });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(stream, { status: 200 }));
    try {
      await expect(streamChat(sampleBody, () => {}, new AbortController().signal)).rejects.toThrow(
        "Gateway busy",
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
