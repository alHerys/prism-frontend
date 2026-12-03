import type * as React from "react";

export interface UploadPanelModel {
  offerChoice: import("../../application/owner-estimate-ports").PreparedOE | undefined;
  chooseOfferSheet: (id: string) => Promise<void>;
  cancelOfferImport: () => void;
  oeChoice: import("../../application/owner-estimate-ports").PreparedOE | undefined;
  chooseOESheet: (id: string) => Promise<void>;
  cancelOEImport: () => void;
  removalTarget: import("../../domain/models").DocumentRecord | undefined;
  removalFailure: string;
  requestRemoval: () => void;
  cancelRemoval: () => void;
  removeOwnerEstimate: () => Promise<void>;
  currentDocument: import("../../domain/models").DocumentRecord | undefined;
  replacing: boolean;
  beginReplacement: () => void;
  cancelReplacement: () => void;
  scope: "procurement" | "vendor";
  embedded: boolean;
  kind: import("../../domain/models").DocumentKind;
  setKind: React.Dispatch<React.SetStateAction<import("../../domain/models").DocumentKind>>;
  busy: boolean;
  processing: string;
  failure: string;
  /**
   * Reads the same file again, when the reader could not read it this time, or opens a read file
   * again whose table could not be uploaded.
   */
  retry?: () => void;
  /** Forgets a read file whose table could not be uploaded ("Batalkan"). */
  giveUp?: () => void;
  upload: (file: File) => Promise<void>;
  oeWorkspace: import("../input-models").OeWorkspaceLink | undefined;
  /** An OE reading that goes on above the pages, while it reads or waits to be reviewed. */
  oeReading?: import("./useSpreadsheetImport").SlotReading;
  /** The Vendor's Rincian Penawaran reading, likewise. */
  offerReading?: import("./useSpreadsheetImport").SlotReading;
  /** The largest Rincian Penawaran workbook taken, in MiB. */
  offerMaxMiB: number;
}
