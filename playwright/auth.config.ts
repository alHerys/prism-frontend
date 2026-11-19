import { defineConfig } from "@playwright/test";
import desktop from "./desktop.config";

export default defineConfig({
  ...desktop,
  testMatch: "auth*.spec.ts",
  outputDir: "../test-results/auth",
  projects: [
    { name: "auth-desktop", use: { viewport: { width: 1366, height: 768 } } },
    { name: "auth-phone", use: { viewport: { width: 390, height: 844 } } },
  ],
});
