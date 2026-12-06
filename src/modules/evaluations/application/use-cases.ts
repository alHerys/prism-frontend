import type { EvaluationsUseCases } from "./commands";
import { requirePriceSnapshot } from "../../price-deviation/application/queries";
import type { EvaluationsGateway, SnapshotExporter } from "./ports";
import type { ProcurementQueries } from "../../procurement/application/queries";
import type { Snapshot } from "../domain/models";
import {
  BERITA_ACARA_NEEDS_COMPLETE_RESULT,
  beritaAcaraFilename,
  buildBeritaAcara,
} from "./berita-acara";
import { latestHEAResult } from "./queries";
export function createEvaluationsUseCases(
  gateway: EvaluationsGateway,
  procurements: ProcurementQueries,
  exporter: SnapshotExporter,
): EvaluationsUseCases {
  return {
    previewHEA: async (snapshot: Snapshot) => {
      if (snapshot.module !== "HEA" || !exporter.previewHEA)
        throw new Error("Pratinjau laporan HEA belum tersedia.");
      const procurement = procurements
        .getSnapshot()
        .procurements.find((p) => p.id === snapshot.procurementId);
      return exporter.previewHEA(
        snapshot,
        procurement ?? { name: "Pengadaan", number: snapshot.procurementId },
      );
    },
    exportSnapshot: async (snapshot: Snapshot) => {
      const procurement = procurements
        .getSnapshot()
        .procurements.find((p) => p.id === snapshot.procurementId);
      const exported =
        snapshot.module === "PRICE_DEVIATION"
          ? requirePriceSnapshot(snapshot, procurements.getSnapshot().vendors)
          : snapshot;
      await exporter.download(
        exported,
        procurement ?? { name: "Bank Data OE", number: "OE-HISTORIS" },
      );
      await gateway.recordExport(snapshot.id);
    },
    downloadBeritaAcara: async (procurementId: string) => {
      const { procurements: list, snapshots, documents } = procurements.getSnapshot();
      const procurement = list.find((p) => p.id === procurementId);
      const snapshot = latestHEAResult(snapshots, procurementId);
      if (!procurement || !exporter.downloadBeritaAcara)
        throw new Error("Berita Acara belum dapat dibuat.");
      if (!snapshot) throw new Error(BERITA_ACARA_NEEDS_COMPLETE_RESULT);
      // Commercial figures come from the OE and Rincian Penawaran confirmed now.
      const content = buildBeritaAcara(snapshot, procurement, documents);
      await exporter.downloadBeritaAcara(content, beritaAcaraFilename(procurement.number));
      await gateway.recordExport(snapshot.id, "BERITA_ACARA");
    },
  };
}
