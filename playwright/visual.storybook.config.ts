import { defineConfig } from "@playwright/test";
import storybook from "./storybook.config";

process.env.PRISM_VISUAL_CAPTURE = "1";

export default defineConfig({
  ...storybook,
  outputDir: "../test-results/visual-storybook",
  snapshotPathTemplate: "{testDir}/../test-results/visual-snapshots/prism/{projectName}/{arg}{ext}",
});
