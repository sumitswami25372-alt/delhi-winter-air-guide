/**
 * Centralized HTTP security headers and Content-Security-Policy configuration.
 *
 * Applied consistently across SSR HTML responses and API endpoints to mitigate
 * clickjacking, MIME sniffing, XSS injection, and unintended cross-origin leaks.
 */

/**
 * Content Security Policy tuned for TanStack Start SSR + Google Fonts + Recharts.
 * - Blocks object/plugin execution (`object-src 'none'`)
 * - Disallows framing (`frame-ancestors 'none'`)
 * - Restricts network connections (`connect-src 'self'`)
 * - Restricts base URI and form targets (`base-uri 'self'; form-action 'self'`)
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(self), interest-cohort=()",
  "x-dns-prefetch-control": "off",
  "cross-origin-opener-policy": "same-origin",
};

/**
 * Return a Response with standardized security headers applied.
 * Adds `Content-Security-Policy` to HTML document responses when missing.
 */
export function applySecurityHeaders(
  response: Response,
  options: { isHtml?: boolean } = {},
): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }
  const contentType = headers.get("content-type") ?? "";
  const isHtml = options.isHtml ?? contentType.includes("text/html");
  if (isHtml && !headers.has("content-security-policy")) {
    headers.set("content-security-policy", CONTENT_SECURITY_POLICY);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
