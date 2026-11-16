import { requireFungsi } from "../../../shared/kernel/fungsi";
import { vendorNameKey } from "../../../shared/kernel/vendor-name";
import { DomainError, requireText } from "../../../shared/kernel/validation";
import { PROCUREMENT_CATEGORIES, type NewProcurement, type ProcurementCategory } from "./models";

/** Returns the input with the Fungsi spelled as in the fixed list. */
export function validateProcurement(input: NewProcurement, existingNumbers: readonly string[]) {
  requireText(input.name, "Nama pengadaan");
  requireText(input.number, "Nomor pengadaan");
  const functionName = requireFungsi(input.functionName);
  if (!input.category || !PROCUREMENT_CATEGORIES.includes(input.category))
    throw new DomainError("REQUIRED", "Pilih Barang, Jasa, atau keduanya.");
  if (existingNumbers.includes(input.number.trim()))
    throw new DomainError("DUPLICATE", "Nomor pengadaan sudah digunakan.");
  return { ...input, functionName, category: input.category as ProcurementCategory };
}
export function validateVendor(name: string, existingNames: readonly string[]) {
  requireText(name, "Nama vendor");
  if (existingNames.some((existing) => vendorNameKey(existing) === vendorNameKey(name)))
    throw new DomainError("DUPLICATE", "Vendor sudah terdaftar.");
}
