import type { Snapshot } from "../../evaluations/domain/models";
import type { DocumentsUseCases } from "../../documents/application/commands";
import type { HistoricalPricesGateway } from "./ports";
export interface HistoricalPricesUseCases {
  exportReferences(ids: string[]): Promise<Snapshot>;
  uploadHistorical: HistoricalPricesGateway["uploadHistorical"];
  confirmDocument: HistoricalPricesGateway["confirmHistorical"];
  /** Original files, to open the source of a Referensi Historis. */
  availableSources: DocumentsUseCases["availableSources"];
  setHistoricalMetadata: HistoricalPricesGateway["setHistoricalMetadata"];
  publishHistory: HistoricalPricesGateway["publishHistory"];
  setComparable: HistoricalPricesGateway["setComparable"];
  estimate: HistoricalPricesGateway["estimate"];
  createBankSnapshot: HistoricalPricesGateway["createBankSnapshot"];
  saveWorkspaceDraft: HistoricalPricesGateway["saveWorkspaceDraft"];
  discardWorkspaceDraft: HistoricalPricesGateway["discardWorkspaceDraft"];
}
