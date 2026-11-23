// @vitest-environment node
import { expect, it } from "vitest";
import { procurementCategory } from "./models";
import { validateProcurement, validateVendor } from "./validation";
it("checks required fields and compares vendor names without changing the input", () => {
  const input = { name: "", functionName: "", category: "Jasa" as const };
  expect(() => validateProcurement(input)).toThrow("Nama pengadaan wajib diisi.");
  expect(() => validateVendor("  Vendor  ", ["vendor"])).toThrow("Vendor sudah terdaftar.");
  expect(() => validateVendor("Other", ["vendor"])).not.toThrow();
});

it("accepts only one of the fixed Fungsi and a Kategori Pengadaan", () => {
  const input = {
    name: "Test",
    functionName: "Maintenance",
    category: procurementCategory({ goods: true, services: false }),
  };
  expect(() => validateProcurement(input)).toThrow("Pilih Fungsi.");
  const valid = { ...input, functionName: "it kalimantan" };
  expect(validateProcurement(valid)).toEqual({ ...valid, functionName: "IT Kalimantan" });
  expect(() =>
    validateProcurement({
      ...valid,
      category: procurementCategory({ goods: false, services: false }),
    }),
  ).toThrow("Pilih Barang, Jasa, atau keduanya.");
});

it("names the Kategori Pengadaan from the two checkboxes", () => {
  expect(procurementCategory({ goods: true, services: false })).toBe("Barang");
  expect(procurementCategory({ goods: false, services: true })).toBe("Jasa");
  expect(procurementCategory({ goods: true, services: true })).toBe("Barang/Jasa");
  expect(procurementCategory({ goods: false, services: false })).toBeUndefined();
});
