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
  material?: string;
  service?: string;
  /** Where the Item is printed in the file. */
  source: string;
  comparable: boolean;
}

export interface Estimate {
  id: string;
  description: string;
  unit: string;
  quantity: string;
  referenceIds: string[];
  /** Harga Satuan of each reference used, Material plus Jasa, by reference id. */
  referencePrices: Record<string, string>;
  unitPrice: string;
  total: string;
  min: string;
  max: string;
  median: string;
  createdAt: string;
}
