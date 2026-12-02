import { logger } from "../logger";

export interface FetchRetryOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  fetchFn?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 200;

function isTransientStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Fetch and parse JSON with an explicit per-attempt timeout and bounded exponential
 * backoff for transient HTTP/network failures. Never retries 4xx client errors (except 429).
 */
export async function fetchJsonWithRetry(
  url: string,
  options: FetchRetryOptions = {},
): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const fetchImpl = options.fetchFn ?? fetch;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: "application/json" },
      });
      if (!res.ok) {
        const err = new Error(`Air data service responded with ${res.status}`);
        if (!isTransientStatus(res.status) || attempt === maxRetries) {
          throw err;
        }
        lastError = err;
        logger.warn("upstream_transient_http", { status: res.status, attempt });
      } else {
        return await res.json();
      }
    } catch (err) {
      lastError = err;
      const isHttpNonTransient =
        err instanceof Error &&
        /^Air data service responded with (\d+)$/.test(err.message) &&
        !isTransientStatus(Number(err.message.match(/\d+$/)?.[0]));
      if (isHttpNonTransient || attempt === maxRetries) {
        throw err;
      }
      logger.warn("upstream_fetch_retry", {
        attempt,
        reason: err instanceof Error ? err.message : "unknown",
      });
    }

    const delay = baseDelayMs * 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  throw lastError instanceof Error ? lastError : new Error("Upstream air data request failed");
}
