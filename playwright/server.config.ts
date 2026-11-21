import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
import desktop from "./desktop.config";

// The mandatory flow against a running backend (see tests/README.md, "Against the backend").
// Vite serves the HTTP runtime on its own port and forwards /api to the backend on 8000.
const port = 5297;

export default defineConfig({
  ...desktop,
  testMatch: "server-flow.spec.ts",
  timeout: 240_000,
  outputDir: "../test-results/server-flow",
  globalSetup: "../tests/helpers/server-accounts.ts",
  // Typed passwords would be kept in a trace, so this suite records none.
  use: {
    ...desktop.use,
    baseURL: process.env.PRISM_PREVIEW_URL || `http://127.0.0.1:${port}`,
    trace: "off",
    actionTimeout: 30_000,
  },
  webServer: process.env.PRISM_PREVIEW_URL
    ? undefined
    : {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        command: `npx vite --host 127.0.0.1 --port ${port} --strictPort`,
        env: { VITE_PRISM_RUNTIME: "server" },
        url: `http://127.0.0.1:${port}`,
        reuseExistingServer: false,
        timeout: 60_000,
      },
  projects: [{ name: "server-desktop", use: { viewport: { width: 1366, height: 768 } } }],
});
