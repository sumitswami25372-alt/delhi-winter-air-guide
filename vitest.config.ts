import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: [
        "src/lib/domain/**",
        "src/lib/http/**",
        "src/lib/security/**",
        "src/lib/chat-client.ts",
        "src/lib/env.server.ts",
        "src/lib/error-capture.ts",
        "src/lib/error-page.ts",
        "src/lib/logger.ts",
        "src/lib/profile-store.ts",
        "src/components/app/**",
        "src/routes/api/**",
      ],
    },
  },
  resolve: {
    alias: { "@": import.meta.dirname + "/src" },
  },
});
