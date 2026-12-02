import { createFileRoute } from "@tanstack/react-router";
import { getServerConfig } from "@/lib/env.server";
import { applySecurityHeaders } from "@/lib/security/headers";

/**
 * Lightweight health-check endpoint for uptime monitoring and readiness probes.
 * Never exposes secret values — reports only boolean configuration availability.
 */
export function handleHealthGet(): Response {
  const config = getServerConfig();
  const payload = {
    status: "ok",
    service: "wintershield-ai",
    timestamp: new Date().toISOString(),
    checks: {
      aiConfigured: config.aiConfigured,
    },
  };
  return applySecurityHeaders(
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    }),
    { isHtml: false },
  );
}

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => handleHealthGet(),
    },
  },
});
