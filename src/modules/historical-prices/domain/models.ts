/**
 * Referensi Historis: one Item Pekerjaan of an OE in Bank Data OE, with its Harga Satuan Material
 * and Jasa as the file prints them. An empty price stays absent.
 */
export interface HistoricalItem {
  id: string;
  /** The OE the Item comes from. */
  documentId: string;
  documentName: string;
  description: string;
  functionName: string;
  period: string;
  unit: string;
  /** Volume as printed, in `unit`, as decimal text; absent when the OE has none. */
  volume?: string;
  /** Uraian of the Kelompok directly above the Item; absent when there is none. Never matched. */
  group?: string;
  material?: string;
  service?: string;
  /** Where the Item is printed in the file. */
  source: string;
  comparable: boolean;
  /** The "Perlu dicek" reasons the server's reader gave its row. */
  checks?: string[];
}

/** Harga satuan acuan and the totals for the requested quantity, as decimal strings. */
export interface EstimatePrice {
  material: string;
  service: string;
  /** Material plus Jasa. */
  unitPrice: string;
  totalMaterial: string;
  totalService: string;
  total: string;
}

/** One Kalkulator OE result: the Bantuan Estimasi for an uraian, unit and quantity. */
export interface Estimate extends EstimatePrice {
  id: string;
  description: string;
  unit: string;
  quantity: string;
  /** The Referensi Historis the price comes from. */
  referenceIds: string[];
  /** The Acuan Mirip among `referenceIds`; absent when none was used. */
  similarIds?: string[];
  createdAt: string;
}

/** What one Kalkulator OE estimate gives. */
export interface EstimateOutcome {
  /** The result, kept; absent when the words found nothing and the Acuan Mirip are not used yet. */
  estimate?: Estimate;
  /** Acuan Mirip found and not used yet; empty once used, or when there are none. */
  similarCandidates: HistoricalItem[];
  /** The search by meaning failed: the price rests on the words alone. */
  similarUnavailable: boolean;
}
