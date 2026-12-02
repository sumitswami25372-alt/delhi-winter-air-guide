import { createFileRoute } from "@tanstack/react-router";
import {
  buildInstructions,
  chatRequestSchema,
  createDetailedRateLimiter,
  DEFAULT_CHAT_MODEL,
  isSameOriginRequest,
  MAX_OUTPUT_TOKENS,
  type ChatStreamLine,
} from "@/lib/domain/chat";
import { getServerConfig } from "@/lib/env.server";
import { logger } from "@/lib/logger";
import { applySecurityHeaders } from "@/lib/security/headers";

const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const allow = createDetailedRateLimiter(RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
const MAX_BODY_BYTES = 64 * 1024;
const textEncoder = new TextEncoder();

const json = (status: number, message: string, extraHeaders: Record<string, string> = {}) =>
  applySecurityHeaders(
    new Response(JSON.stringify({ error: message }), {
      status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        ...extraHeaders,
      },
    }),
    { isHtml: false },
  );

function extractClientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "anonymous"
  );
}

/**
 * Request handler for `POST /api/chat` with CSRF origin checks, Content-Type
 * enforcement, byte-bounded body validation, sliding-window rate limiting,
 * environment validation, and streaming NDJSON output.
 */
export async function handleChatPost(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request.headers)) {
    logger.security("chat_origin_rejected", {
      secFetchSite: request.headers.get("sec-fetch-site"),
    });
    return json(403, "Forbidden");
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    logger.security("chat_invalid_content_type", { contentType });
    return json(415, "Unsupported media type");
  }

  const ip = extractClientIp(request.headers);
  const quota = allow(ip);
  if (!quota.allowed) {
    logger.security("chat_rate_limited", { retryAfterSeconds: quota.retryAfterSeconds });
    return json(429, "Too many questions in a short time. Please wait a few minutes.", {
      "retry-after": String(quota.retryAfterSeconds),
      "x-ratelimit-limit": String(RATE_LIMIT_MAX),
      "x-ratelimit-remaining": "0",
    });
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    logger.security("chat_payload_too_large", { declaredLength });
    return json(413, "Request too large");
  }

  const raw = await request.text();
  if (textEncoder.encode(raw).byteLength > MAX_BODY_BYTES) {
    logger.security("chat_payload_too_large", { actualLength: raw.length });
    return json(413, "Request too large");
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    logger.warn("chat_invalid_json");
    return json(400, "Invalid JSON");
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    logger.warn("chat_invalid_schema", { issueCount: parsed.error.issues.length });
    return json(400, "Invalid request");
  }

  if (!getServerConfig().aiConfigured) {
    logger.error("chat_ai_key_missing");
    return json(503, "The assistant is temporarily unavailable.");
  }

  const { streamResponse, GatewayError, PaymentRequiredError, RateLimitError } =
    await import("@lovable.dev/ai-gateway");
  const { messages, profile, air } = parsed.data;

  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, line: ChatStreamLine) =>
    controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));

  const friendly = (err: unknown) => {
    if (err instanceof RateLimitError)
      return "The assistant is busy. Please try again in a minute.";
    if (err instanceof PaymentRequiredError)
      return "The assistant is temporarily unavailable (usage limit reached).";
    if (err instanceof GatewayError)
      return "The assistant could not answer right now. Please try again.";
    return "Something went wrong while answering.";
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const events = await streamResponse(
          {
            model: DEFAULT_CHAT_MODEL,
            instructions: buildInstructions(profile, air),
            input: messages.map((m) => ({ role: m.role, content: m.content })),
            max_output_tokens: MAX_OUTPUT_TOKENS,
          },
          { signal: request.signal },
        );
        for await (const event of events) {
          if (event.type === "response.output_text.delta") {
            send(controller, { t: "delta", v: event.delta });
          }
        }
        send(controller, { t: "done" });
      } catch (err) {
        logger.error("chat_stream_failed", {
          error: err instanceof Error ? err.message : "unknown",
        });
        send(controller, { t: "error", message: friendly(err) });
      } finally {
        controller.close();
      }
    },
  });

  return applySecurityHeaders(
    new Response(stream, {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store",
        "x-ratelimit-limit": String(RATE_LIMIT_MAX),
        "x-ratelimit-remaining": String(quota.remaining),
      },
    }),
    { isHtml: false },
  );
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => handleChatPost(request),
    },
  },
});
