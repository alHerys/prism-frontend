import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
import desktop from "./desktop.config";

// OE and Rincian Penawaran read by the server's reader, in the HTTP runtime against a fake PRISM
// API the test answers itself (see tests/README.md, "Spreadsheet dibaca server").
const port = 5298;

export default defineConfig({
  ...desktop,
  testMatch: "spreadsheet-reading.spec.ts",
  timeout: 120_000,
  outputDir: "../test-results/spreadsheet-reading",
  use: { ...desktop.use, baseURL: process.env.PRISM_PREVIEW_URL || `http://127.0.0.1:${port}` },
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
  projects: [
    { name: "reading-desktop", use: { viewport: { width: 1366, height: 768 } } },
    { name: "reading-phone", use: { viewport: { width: 390, height: 844 } } },
  ],
});
