import type { HistoricalPricesUseCases } from "./commands";
import type { EvaluationsUseCases } from "../../evaluations/application/commands";
import type { DocumentsUseCases } from "../../documents/application/commands";
import type { HistoricalDrivePort, HistoricalPricesGateway, OeWorkbookPort } from "./ports";
import { oeWorkbook, oeWorkbookFileName } from "../domain/oe-workspace";
import { finishedOe } from "../domain/oe-workspace-prices";
import { createHistoricalFolderUseCases } from "./historical-folder-use-cases";
import type { Delay } from "../../../shared/kernel/binary-source";
import { DomainError } from "../../../shared/kernel/validation";

export interface HistoricalPricesDependencies {
  gateway: HistoricalPricesGateway;
  delay: Delay;
  documents: Pick<
    DocumentsUseCases,
    | "availableSources"
    | "prepareOwnerEstimate"
    | "publishWorkspaceOwnerEstimate"
    | "releaseOwnerEstimate"
    | "saveAndConfirmOwnerEstimate"
    | "discardUpload"
    | "removeOwnerEstimate"
  >;
  evaluations: Pick<EvaluationsUseCases, "exportSnapshot">;
  /** Reads Drive folders of OE Historis; absent where no Drive is offered for them. */
  drive?: HistoricalDrivePort;
  workbook: OeWorkbookPort;
}
export function createHistoricalPricesUseCases({
  gateway,
  delay,
  documents,
  evaluations,
  drive,
  workbook,
}: HistoricalPricesDependencies): HistoricalPricesUseCases {
  return {
    exportReferences: async (ids: string[]) => {
      const snapshot = await gateway.createBankSnapshot(ids);
      await evaluations.exportSnapshot(snapshot);
      return snapshot;
    },
    uploadHistorical: (...args: Parameters<HistoricalPricesGateway["uploadHistorical"]>) =>
      gateway.uploadHistorical(...args),
    historicalMaxBytes: gateway.historicalMaxBytes,
    ...(drive ? { folder: createHistoricalFolderUseCases(drive) } : {}),
    confirmDocument: (...args: Parameters<HistoricalPricesGateway["confirmHistorical"]>) =>
      gateway.confirmHistorical(...args),
    availableSources: () => documents.availableSources(),
    setHistoricalMetadata: (
      ...args: Parameters<HistoricalPricesGateway["setHistoricalMetadata"]>
    ) => gateway.setHistoricalMetadata(...args),
    publishHistory: (...args: Parameters<HistoricalPricesGateway["publishHistory"]>) =>
      gateway.publishHistory(...args),
    setComparable: (...args: Parameters<HistoricalPricesGateway["setComparable"]>) =>
      gateway.setComparable(...args),
    estimate: async (...args: Parameters<HistoricalPricesGateway["estimate"]>) => {
      await delay(800);
      return gateway.estimate(...args);
    },
    unitPriceAids: (...args: Parameters<HistoricalPricesGateway["unitPriceAids"]>) =>
      gateway.unitPriceAids(...args),
    createBankSnapshot: (...args: Parameters<HistoricalPricesGateway["createBankSnapshot"]>) =>
      gateway.createBankSnapshot(...args),
    saveWorkspaceDraft: (...args: Parameters<HistoricalPricesGateway["saveWorkspaceDraft"]>) =>
      gateway.saveWorkspaceDraft(...args),
    discardWorkspaceDraft: (
      ...args: Parameters<HistoricalPricesGateway["discardWorkspaceDraft"]>
    ) => gateway.discardWorkspaceDraft(...args),
    exportOe: async (oe) => {
      const bytes = await workbook.write(oe);
      workbook.download(bytes, oeWorkbookFileName(oe.procurement.number));
    },
    finishOe: async ({ procurement, tree, prices }) => {
      const oe = finishedOe(tree, prices);
      const complete = gateway.completeWorkspaceDraft?.bind(gateway);
      // Keeps the tree as finished; an OE already uploaded or Selesai is refused here. Where the
      // server finishes in one step, it keeps the tree itself, or nothing when it refuses.
      if (!complete) await gateway.saveWorkspaceDraft(procurement.id, oe.tree);
      const bytes = await workbook.write(
        oeWorkbook(procurement, "done", oe.tree, (node) => oe.prices[node.id]),
      );
      const file = {
        name: oeWorkbookFileName(procurement.number),
        size: bytes.byteLength,
        arrayBuffer: async () =>
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        // Written just now in PRISM's own layout: nothing for the server's reader to work out.
        ownLayout: true as const,
      };
      const read = await documents.prepareOwnerEstimate(file, () => {});
      const sheet = read.sheets[0];
      if (!sheet || sheet.table.warnings.length) {
        documents.releaseOwnerEstimate(read.id);
        throw new DomainError(
          "OE_UNREADABLE",
          sheet
            ? `Berkas OE perlu diperiksa: ${sheet.table.warnings[0]}`
            : "Tabel OE tidak terbaca.",
        );
      }
      if (complete) {
        documents.releaseOwnerEstimate(read.id);
        return complete({
          procurementId: procurement.id,
          oe,
          fileName: file.name,
          bytes,
          sheet: sheet.table,
        });
      }
      const uploaded = await documents.publishWorkspaceOwnerEstimate({
        pendingId: read.id,
        sheetId: sheet.id,
        procurementId: procurement.id,
      });
      let confirmed;
      try {
        confirmed = await documents.saveAndConfirmOwnerEstimate({
          documentId: uploaded.id,
          expectedRevision: uploaded.revision,
          edits: [],
          acknowledged: false,
        });
      } catch (error) {
        await documents.discardUpload(uploaded).catch(() => undefined);
        throw error;
      }
      try {
        return await gateway.finishWorkspaceDraft(procurement.id, oe, confirmed.id);
      } catch (error) {
        // The Draft stays a Draft, so it must not leave an OE Pengadaan behind.
        await documents
          .removeOwnerEstimate(procurement.id, confirmed.id, confirmed.revision)
          .catch(() => undefined);
        throw error;
      }
    },
  };
}
