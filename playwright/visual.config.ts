import { defineConfig } from "@playwright/test";
import desktop from "./desktop.config";

process.env.PRISM_VISUAL_CAPTURE = "1";

export default defineConfig({
  ...desktop,
  outputDir: "../test-results/visual",
  snapshotPathTemplate: "{testDir}/../test-results/visual-snapshots/prism/{projectName}/{arg}{ext}",
});
