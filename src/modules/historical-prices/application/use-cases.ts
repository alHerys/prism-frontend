import type { HistoricalPricesUseCases } from "./commands";
import type { EvaluationsUseCases } from "../../evaluations/application/commands";
import type { DocumentsUseCases } from "../../documents/application/commands";
import type { HistoricalDrivePort, HistoricalPricesGateway, OeWorkbookPort } from "./ports";
import { oeWorkbookFileName } from "../domain/oe-workspace";
import { createHistoricalFolderUseCases } from "./historical-folder-use-cases";
import type { Delay } from "../../../shared/kernel/binary-source";

export interface HistoricalPricesDependencies {
  gateway: HistoricalPricesGateway;
  delay: Delay;
  documents: Pick<DocumentsUseCases, "availableSources">;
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
  };
}
