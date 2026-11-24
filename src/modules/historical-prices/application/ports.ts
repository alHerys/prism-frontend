import type { DocumentRecord } from "../../documents/domain/models";
import type { Estimate } from "../domain/models";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { Snapshot } from "../../evaluations/domain/models";

export interface HistoricalPricesGateway {
  /**
   * Reads an OE Historis with the OE reader into a Draft that belongs to no Pengadaan. A file whose
   * contents are already in Bank Data OE is refused.
   */
  uploadHistorical(file: BinarySource, progress: (label: string) => void): Promise<DocumentRecord>;
  setHistoricalMetadata(
    id: string,
    input: {
      functionName: string;
      period: string;
    },
    expectedRevision: number,
  ): Promise<DocumentRecord>;
  publishHistory(id: string, expectedRevision: number): Promise<DocumentRecord>;
  setComparable(id: string, value: boolean): Promise<void>;
  estimate(input: {
    description: string;
    unit: string;
    quantity: string;
    referenceIds: string[];
  }): Promise<Estimate>;
  createBankSnapshot(referenceIds: string[]): Promise<Snapshot>;
}
