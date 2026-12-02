import { z } from "zod";

/**
 * Server-side environment configuration and validation.
 *
 * Strictly read-only on the server (`*.server.ts` convention).
 * Secret values are never logged or exposed to client bundles.
 */
const serverEnvSchema = z.object({
  LOVABLE_API_KEY: z.string().trim().min(1).optional(),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

export interface ServerConfig {
  lovableApiKey: string | undefined;
  nodeEnv: "development" | "production" | "test";
  aiConfigured: boolean;
}

/**
 * Read and validate server environment variables from `process.env`.
 */
export function getServerConfig(
  env: Record<string, string | undefined> = process.env,
): ServerConfig {
  const parsed = serverEnvSchema.safeParse({
    LOVABLE_API_KEY: env["LOVABLE_API_KEY"] || undefined,
    NODE_ENV: env["NODE_ENV"] || "development",
  });

  if (!parsed.success) {
    return {
      lovableApiKey: undefined,
      nodeEnv: "development",
      aiConfigured: false,
    };
  }

  const lovableApiKey = parsed.data.LOVABLE_API_KEY;
  return {
    lovableApiKey,
    nodeEnv: parsed.data.NODE_ENV,
    aiConfigured: typeof lovableApiKey === "string" && lovableApiKey.length > 0,
  };
}
