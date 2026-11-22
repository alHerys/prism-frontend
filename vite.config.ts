import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { pertaminaServer } from "./scripts/pertamina-server";
export default defineConfig(async ({ mode }) => {
  const pertamina = mode === "pertamina" || Boolean(process.env.PRISM_PERTAMINA_PACKAGE_URL);
  return {
    define: { "import.meta.env.VITE_PERTAMINA_ENABLED": JSON.stringify(String(pertamina)) },
    server: {
      proxy: pertamina
        ? undefined
        : {
            // The backend serves every route under /api, so the prefix is kept.
            "/api": {
              target: process.env.PRISM_BACKEND_URL || "http://127.0.0.1:8000",
              changeOrigin: true,
            },
          },
    },
    plugins: [react(), ...(pertamina ? [await pertaminaServer()] : [])],
    test: {
      include: ["src/**/*.test.{ts,tsx}"],
      environment: "jsdom",
      setupFiles: ["./src/test-setup.ts"],
    },
  };
});
