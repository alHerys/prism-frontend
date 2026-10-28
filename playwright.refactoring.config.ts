import { defineConfig } from "@playwright/test";
import desktop from "./playwright.config";

process.env.PRISM_VISUAL_CAPTURE = "1";

export default defineConfig({
  ...desktop,
  outputDir: "test-results/refactoring-run",
  snapshotPathTemplate: "{testDir}/../test-results/refactoring-baseline/{projectName}/{arg}{ext}",
  projects: [
    ...desktop.projects!.map((project) => ({ ...project, testMatch: "desktop.spec.ts" })),
    {
      name: "spreadsheet-1520",
      testMatch: "refactoring-visual.spec.ts",
      use: { viewport: { width: 1520, height: 842 } },
    },
    {
      name: "phone-390",
      testMatch: "refactoring-visual.spec.ts",
      use: { viewport: { width: 390, height: 844 } },
    },
  ],
});
