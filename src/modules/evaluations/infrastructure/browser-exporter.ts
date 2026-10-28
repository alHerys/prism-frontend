import type { SnapshotExporter } from "../application/ports";

export function createBrowserSnapshotExporter(): SnapshotExporter {
  return {
    previewHEA: async (snapshot, procurement) => {
      const { previewHEAReport } = await import("./workbook");
      return previewHEAReport(snapshot, procurement);
    },
    download: async (snapshot, procurement) => {
      const { downloadSnapshot } = await import("./workbook");
      await downloadSnapshot(snapshot, procurement);
    },
  };
}
