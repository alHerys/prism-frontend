import type { Snapshot } from "../../evaluations/domain/models";
import type { DocumentsUseCases } from "../../documents/application/commands";
import type { HistoricalPricesGateway } from "./ports";
export interface HistoricalPricesUseCases {
  exportReferences(ids: string[]): Promise<Snapshot>;
  upload: DocumentsUseCases["upload"];
  confirmDocument: DocumentsUseCases["confirmDocument"];
  setHistoricalMetadata: HistoricalPricesGateway["setHistoricalMetadata"];
  publishHistory: HistoricalPricesGateway["publishHistory"];
  setComparable: HistoricalPricesGateway["setComparable"];
  estimate: HistoricalPricesGateway["estimate"];
  getHistoricalStatistics: HistoricalPricesGateway["getHistoricalStatistics"];
  createBankSnapshot: HistoricalPricesGateway["createBankSnapshot"];
}
