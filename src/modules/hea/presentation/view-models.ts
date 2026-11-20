import type * as React from "react";

export interface HEAPanelModel {
  p: import("../../procurement/domain/models").Procurement;
  eligibleDocumentIds: string[];
  unopenedDocumentNames: string[];
  prefs: { barang: string; jasa: string };
  setPrefs: React.Dispatch<React.SetStateAction<{ barang: string; jasa: string }>>;
  busy: boolean;
  prefsComplete: boolean;
  chosen: import("../../evaluations/domain/models").Snapshot | undefined;
  /** What-if starts from the shown result: it is the latest Hasil Evaluasi HEA and complete. */
  canOpenWhatIf: boolean;
  evaluate: () => Promise<void>;
}
