import { defineConfig } from "@playwright/test";
import desktop from "./desktop.config";
process.env.PRISM_VISUAL_CAPTURE = "1";
export default defineConfig({
  ...desktop,
  testMatch: "desktop.spec.ts",
  outputDir: "../test-results/workspace-visual",
  snapshotPathTemplate:
    "{testDir}/../test-results/workspace-snapshots/prism/{projectName}/{arg}{ext}",
});
