/**
 * Structured logging and observability helper with automatic secret redaction.
 *
 * Emits single-line JSON log records suitable for Vercel/Nitro log ingestion
 * and supports registering external monitoring sinks via Dependency Inversion.
 */

export type LogLevel = "info" | "warn" | "error" | "security";

export interface LogRecord {
  level: LogLevel;
  event: string;
  timestamp: string;
  context?: Record<string, unknown>;
}

export type LogSink = (record: LogRecord) => void;

const REDACTED = "[REDACTED]";
const SENSITIVE_KEY_PATTERN =
  /^(.*?(?:api[-_]?key|secret|token|password|passwd|authorization|cookie|credential).*)$/i;

const sinks = new Set<LogSink>();

/**
 * Register a monitoring/telemetry sink to receive structured log records.
 * Returns an unsubscribe function.
 */
export function registerLogSink(sink: LogSink): () => void {
  sinks.add(sink);
  return () => {
    sinks.delete(sink);
  };
}

/**
 * Recursively redact sensitive fields from log context objects so secrets
 * can never be emitted to stdout, stderr, or monitoring pipelines.
 */
export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      clean[key] = SENSITIVE_KEY_PATTERN.test(key) ? REDACTED : redactSensitive(val, depth + 1);
    }
    return clean;
  }
  return String(value);
}

function emit(level: LogLevel, event: string, context?: Record<string, unknown>): LogRecord {
  const safeContext =
    context && Object.keys(context).length > 0
      ? (redactSensitive(context) as Record<string, unknown>)
      : undefined;
  const record: LogRecord = {
    level,
    event,
    timestamp: new Date().toISOString(),
    ...(safeContext !== undefined ? { context: safeContext } : {}),
  };
  const line = JSON.stringify(record);
  if (level === "error" || level === "security") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
  for (const sink of sinks) {
    try {
      sink(record);
    } catch {
      /* Monitoring sinks must never break application execution. */
    }
  }
  return record;
}

export const logger = {
  info: (event: string, context?: Record<string, unknown>) => emit("info", event, context),
  warn: (event: string, context?: Record<string, unknown>) => emit("warn", event, context),
  error: (event: string, context?: Record<string, unknown>) => emit("error", event, context),
  security: (event: string, context?: Record<string, unknown>) => emit("security", event, context),
};
