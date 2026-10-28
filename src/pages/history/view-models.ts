import type * as React from "react";

export interface HistoryPageModel {
  state: {
    documents: readonly import("../../modules/documents/domain/models").DocumentRecord[];
    procurements: readonly import("../../modules/procurement/domain/models").Procurement[];
    vendors: readonly import("../../modules/procurement/domain/models").Vendor[];
    snapshots: readonly import("../../modules/evaluations/domain/models").Snapshot[];
    events: readonly import("../../modules/evaluations/domain/models").Activity[];
  };
  tab: string;
  setTab: React.Dispatch<React.SetStateAction<string>>;
  query: string;
  setQuery: React.Dispatch<React.SetStateAction<string>>;
  module: string;
  setModule: React.Dispatch<React.SetStateAction<string>>;
  procurement: string;
  setProcurement: React.Dispatch<React.SetStateAction<string>>;
  start: string;
  setStart: React.Dispatch<React.SetStateAction<string>>;
  end: string;
  setEnd: React.Dispatch<React.SetStateAction<string>>;
  events: readonly import("../../modules/evaluations/domain/models").Activity[];
  results: readonly import("../../modules/evaluations/domain/models").Snapshot[];
  activityChart: [string, number][];
  maxCount: number;
  visibleDocuments: readonly import("../../modules/documents/domain/models").DocumentRecord[];
  procurementName: (id?: string | undefined) => string;
}
