import type { SnapshotExporter } from "../application/ports";
import { downloadBytes } from "../../../infrastructure/browser/download";

/** The Pertamina Patra Niaga logo of the Masuk page, as the PNG a Word header can hold. */
const BERITA_ACARA_LOGO = "/logos/pertamina-patra-niaga.png";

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
    downloadBeritaAcara: async (content, filename) => {
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        const [{ writeBeritaAcara }, logo] = await Promise.all([
          import("./berita-acara-docx"),
          fetch(BERITA_ACARA_LOGO).then(async (response) => {
            if (!response.ok) throw new Error(`Logo ${response.status}`);
            return new Uint8Array(await response.arrayBuffer());
          }),
        ]);
        bytes = await writeBeritaAcara(content, logo);
      } catch {
        throw new Error("Berita Acara belum dapat dibuat. Coba kembali.");
      }
      downloadBytes(
        bytes,
        filename,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
    },
  };
}
