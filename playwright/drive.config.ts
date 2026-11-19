import { defineConfig } from "@playwright/test";
import desktop from "./desktop.config";
export default defineConfig({
  ...desktop,
  testMatch: "drive-folder.spec.ts",
  timeout: 120_000,
  outputDir: "../test-results/drive-folder",
  projects: [
    { name: "drive-desktop", use: { viewport: { width: 1366, height: 768 } } },
    { name: "drive-phone", use: { viewport: { width: 390, height: 844 } } },
  ],
});
