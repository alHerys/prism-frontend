import type * as React from "react";

/** The `?tab=` value of each Tahap Kerja on Detail Pengadaan. */
export type WorkStageTab = "dokumen" | "hea" | "harga" | "riwayat";

export interface ProcurementDetailModel {
  id: string | undefined;
  tab: WorkStageTab;
  /** The address of a Tahap Kerja, keeping the document source. */
  stageSearch: (tab: WorkStageTab) => string;
  stages: import("../../modules/procurement/application/stage").WorkStages | undefined;
  p: import("../../modules/procurement/domain/models").Procurement | undefined;
  vendorOpen: boolean;
  setVendorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  vendorName: string;
  setVendorName: React.Dispatch<React.SetStateAction<string>>;
  docs: import("../../modules/documents/domain/models").DocumentRecord[];
  vendors: import("../../modules/procurement/domain/models").Vendor[];
  addVendor: (e: React.FormEvent<Element>) => Promise<void>;
  dateTime: (value: string) => string;
  /** The activity of this Pengadaan, newest first. */
  events: import("../../modules/evaluations/domain/models").Activity[];
}
