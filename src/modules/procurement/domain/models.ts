import type { Preferences } from "../../hea/domain/models";

export interface Procurement {
  id: string;
  name: string;
  number: string;
  functionName: string;
  category: ProcurementCategory;
  createdAt: string;
  preferences?: Preferences;
  preferenceRevision: number;
  preferenceConfirmed: boolean;
}

export interface Vendor {
  id: string;
  procurementId: string;
  name: string;
  // Older records did not capture an addition timestamp.
  createdAt?: string;
}

/** Kategori Pengadaan: what the Fungsi needs, goods, services or both. */
export type ProcurementCategory = "Barang" | "Jasa" | "Barang/Jasa";
export const PROCUREMENT_CATEGORIES: readonly ProcurementCategory[] = [
  "Barang",
  "Jasa",
  "Barang/Jasa",
];

export function procurementCategory(choice: {
  goods: boolean;
  services: boolean;
}): ProcurementCategory | undefined {
  if (choice.goods && choice.services) return "Barang/Jasa";
  if (choice.goods) return "Barang";
  if (choice.services) return "Jasa";
  return undefined;
}

/** What the Evaluator types; the number is made when the Pengadaan is saved. */
export interface NewProcurement {
  name: string;
  functionName: string;
  category: ProcurementCategory | undefined;
}
