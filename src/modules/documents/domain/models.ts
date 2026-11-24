import type { PriceSourceItem, PricePair } from "../../price-deviation/domain/models";
import type { HistoricalItem } from "../../historical-prices/domain/models";
import { spreadsheetIssues } from "./spreadsheet";
import type { SpreadsheetReview } from "./spreadsheet";
import type { OEReview } from "./owner-estimate";

export type DocumentKind = "FORM_A5" | "OE" | "OFFER" | "HISTORICAL_OE";

export type Status = "REVIEW_REQUIRED" | "CONFIRMED";

/** The five Form A5 figures used by HEA. */
export const a5Keys = ["hpb", "hpj", "knb", "tkdn_barang", "tkdn_jasa"] as const;
export type A5Field = (typeof a5Keys)[number];

/** One Komponen Biaya line, named as printed on Form A5. */
export interface CostComponent {
  name: string;
  /** Biaya Dalam Negeri. */
  domestic: string;
  /** Biaya Luar Negeri. */
  foreign: string;
  /** Biaya Total as printed. */
  total: string;
}

/** A total line as printed: Biaya Dalam Negeri, Biaya Luar Negeri and Biaya Total. */
export interface PrintedCostTotal {
  domestic: string;
  foreign: string;
  total: string;
}

/** The Komponen Biaya table of Form A5 in printed order; %TKDN per line is not kept. */
export interface CostComponents {
  goods: CostComponent[];
  services: CostComponent[];
  printed: {
    /** Sub jumlah of the Barang lines. */
    goods: PrintedCostTotal;
    /** Sub jumlah of the Jasa lines. */
    services: PrintedCostTotal;
    /** Jumlah barang dan jasa. */
    combined: PrintedCostTotal;
    /** Jumlah Nilai Penawaran. */
    offerTotal: string;
  };
}

export type A5Values = Record<A5Field, string> & {
  /** Present only when the Form A5 prints a readable Komponen Biaya table. */
  komponen_biaya?: CostComponents;
};

export interface Source {
  field: string;
  location: string;
  quote: string;
}

export interface DocumentRecord {
  id: string;
  /** Empty on an OE Historis, which belongs to no Pengadaan. */
  procurementId: string;
  vendorId?: string;
  sourceId: string;
  sha256?: string;
  candidateVendorName?: string;
  name: string;
  kind: DocumentKind;
  uploadedAt: string;
  revision: number;
  status: Status;
  supersededBy?: string;
  removedAt?: string;
  candidate?: A5Values;
  reviewed?: A5Values;
  warnings: string[];
  acknowledged: boolean;
  sources: Source[];
  groups: string[];
  selectedGroup?: string;
  pairs: PricePair[];
  functionName?: string;
  period?: string;
  published: boolean;
  historicalItems?: HistoricalItem[];
  priceItems?: PriceSourceItem[];
  ownerEstimate?: OEReview;
  offerSpreadsheet?: SpreadsheetReview & { status: Status; acknowledged: boolean };
}

export interface UploadInput {
  procurementId: string;
  vendorId?: string;
  kind: DocumentKind;
  sourceId: string;
  name: string;
  functionName?: string;
  period?: string;
  replacement?: { id: string; revision: number };
}

/** Whether a document holds data the Evaluator can see and that evaluation can use. */
export function reviewDataState(
  document: DocumentRecord,
): "complete" | "unresolved" | "unavailable" {
  if (document.kind === "FORM_A5") return document.reviewed ? "complete" : "unavailable";
  const table = document.kind === "OE" ? document.ownerEstimate : document.offerSpreadsheet;
  if (!table) return "unavailable";
  return spreadsheetIssues(table.reviewed ?? table.candidate).length ? "unresolved" : "complete";
}
