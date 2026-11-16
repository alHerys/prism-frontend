// @vitest-environment node
import { expect, it } from "vitest";
import { procurementCategory } from "./models";
import { validateProcurement, validateVendor } from "./validation";
it("checks required fields before duplicates and compares vendor names without changing the input", () => {
  const input = { name: "", number: "T-1", functionName: "", category: "Jasa" as const };
  expect(() => validateProcurement(input, ["T-1"])).toThrow("Nama pengadaan wajib diisi.");
  expect(() =>
    validateProcurement({ ...input, name: "Test", functionName: "Asset Operation Kalimantan" }, [
      "T-1",
    ]),
  ).toThrow("Nomor pengadaan sudah digunakan.");
  expect(() => validateVendor("  Vendor  ", ["vendor"])).toThrow("Vendor sudah terdaftar.");
  expect(() => validateVendor("Other", ["vendor"])).not.toThrow();
});

it("accepts only one of the fixed Fungsi and a Kategori Pengadaan", () => {
  const input = {
    name: "Test",
    number: "T-2",
    functionName: "Maintenance",
    category: procurementCategory({ goods: true, services: false }),
  };
  expect(() => validateProcurement(input, [])).toThrow("Pilih Fungsi.");
  const valid = { ...input, functionName: "it kalimantan" };
  expect(validateProcurement(valid, [])).toEqual({ ...valid, functionName: "IT Kalimantan" });
  expect(() =>
    validateProcurement(
      { ...valid, category: procurementCategory({ goods: false, services: false }) },
      [],
    ),
  ).toThrow("Pilih Barang, Jasa, atau keduanya.");
});

it("names the Kategori Pengadaan from the two checkboxes", () => {
  expect(procurementCategory({ goods: true, services: false })).toBe("Barang");
  expect(procurementCategory({ goods: false, services: true })).toBe("Jasa");
  expect(procurementCategory({ goods: true, services: true })).toBe("Barang/Jasa");
  expect(procurementCategory({ goods: false, services: false })).toBeUndefined();
});
