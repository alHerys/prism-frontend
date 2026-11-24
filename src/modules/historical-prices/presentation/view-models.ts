import type * as React from "react";
import type { DocumentRecord } from "../../documents/domain/models";
import type { HistoricalPricesData } from "../application/queries";
import type { HistoricalLibrary } from "./bank-overview";

export interface BankPageModel {
  state: HistoricalPricesData;
  library: HistoricalLibrary;
  /** OE Workspace counts by status. */
  workspace: { draft: number; done: number };
  openUpload: () => void;
  continueDraft: (document: DocumentRecord) => void;
  showUpload: boolean;
  setShowUpload: (open: boolean) => void;
  functionName: string;
  setFunctionName: React.Dispatch<React.SetStateAction<string>>;
  period: string;
  setPeriod: React.Dispatch<React.SetStateAction<string>>;
  busy: string;
  notice: string;
  error: string;
  draft: DocumentRecord | undefined;
  upload: (file?: File | undefined) => Promise<void>;
  /** A file was just read; its Draft review takes the focus. */
  uploaded: boolean;
  saveDraft: () => Promise<void>;
  confirmDraft: () => Promise<void>;
  publishDraft: () => Promise<void>;
}
