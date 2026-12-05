import { describe, expect, it } from "vitest";
import type { FolderFile } from "./folder";
import { folderPreview } from "./folder-preview";

let sequence = 0;
const file = (patch: Partial<FolderFile> & Pick<FolderFile, "name" | "role">): FolderFile => ({
  id: `file-${++sequence}`,
  format: patch.name.endsWith(".pdf") ? "PDF" : "XLSX",
  byteSize: 1000,
  version: "1",
  vendorName: null,
  problem: null,
  alreadyPresent: false,
  sourceUrl: `/files/${patch.name}`,
  ...patch,
});
const oe = (name = "OE.xlsx", patch: Partial<FolderFile> = {}) =>
  file({ name, role: "OE", ...patch });
const formA5 = (vendorName: string | null, patch: Partial<FolderFile> = {}) =>
  file({
    name: `Form A5 ${vendorName ?? "tanpa nama"}.pdf`,
    role: "FORM_A5",
    vendorName,
    ...patch,
  });
const offer = (vendorName: string | null, patch: Partial<FolderFile> = {}) =>
  file({
    name: `Penawaran ${vendorName ?? "tanpa nama"}.xlsx`,
    role: "VENDOR_BID",
    vendorName,
    ...patch,
  });

describe("previewing a Folder Pengadaan", () => {
  it("groups Form A5 and Rincian Penawaran per Vendor name, whatever the letter case", () => {
    const files = [
      oe(),
      formA5("PT Karang Bahari Wiratama"),
      offer("CV Lumut Samudra Catindo"),
      offer("pt karang bahari wiratama"),
      formA5("CV LUMUT SAMUDRA CATINDO"),
    ];
    const preview = folderPreview(files);
    expect(preview.oe).toBe(files[0]);
    expect(preview.vendors).toEqual([
      { name: "PT Karang Bahari Wiratama", formA5: files[1], offer: files[3] },
      { name: "CV Lumut Samudra Catindo", formA5: files[4], offer: files[2] },
    ]);
    expect(preview.taken).toEqual([files[0], files[1], files[3], files[4], files[2]]);
    expect(preview.missing).toBe(0);
    expect(preview.unused).toEqual([]);
  });

  it("leaves out files with a problem, files that are not input, and files not read", () => {
    const files = [
      oe("OE.xlsx", { problem: "UNREADABLE" }),
      formA5("PT Karang Bahari Wiratama"),
      offer("PT Karang Bahari Wiratama", { problem: "CHANGED_WHILE_READING" }),
      file({ name: "Perhitungan HEA.xlsx", role: "OTHER" }),
      file({
        name: "Foto lokasi.jpg",
        role: "OTHER",
        format: "OTHER",
        problem: "UNSUPPORTED_FORMAT",
      }),
      file({
        name: "Lampiran",
        role: "OTHER",
        format: "FOLDER",
        byteSize: null,
        problem: "SUBFOLDER",
      }),
    ];
    const preview = folderPreview(files);
    expect(preview.oe).toBeNull();
    expect(preview.vendors).toEqual([
      { name: "PT Karang Bahari Wiratama", formA5: files[1], offer: null },
    ]);
    expect(preview.taken).toEqual([files[1]]);
    expect(preview.unused).toEqual([
      { file: files[0], reason: "UNREADABLE" },
      { file: files[3], reason: "NOT_INPUT" },
      { file: files[4], reason: "UNSUPPORTED_FORMAT" },
      { file: files[5], reason: "SUBFOLDER" },
    ]);
    // A file that changed while it was read is not read: Coba lagi, never taken or "Tidak dipakai".
    expect(preview.failed).toEqual([files[2]]);
  });

  it("counts a missing OE and each Form A5 or Rincian Penawaran a shown Vendor lacks", () => {
    expect(folderPreview([formA5("PT Karang Bahari Wiratama"), offer("CV Lumut")]).missing).toBe(3);
    expect(folderPreview([oe(), offer("CV Lumut")]).missing).toBe(1);
    // A file left out does not fill its slot.
    expect(
      folderPreview([oe(), formA5("CV Lumut"), offer("CV Lumut", { problem: "TOO_LARGE" })])
        .missing,
    ).toBe(1);
  });

  it("shows files without a Vendor name as Vendor belum diketahui and does not take them", () => {
    const files = [oe(), offer(null), formA5("  "), formA5("CV Lumut"), offer("CV Lumut")];
    const preview = folderPreview(files);
    expect(preview.unknownVendor).toEqual([files[1], files[2]]);
    expect(preview.vendors.map((vendor) => vendor.name)).toEqual(["CV Lumut"]);
    expect(preview.taken).toEqual([files[0], files[3], files[4]]);
    expect(preview.missing).toBe(0);
  });

  it("shows documents the Pengadaan already has without taking them", () => {
    const files = [
      oe("OE.xlsx", { alreadyPresent: true }),
      formA5("CV Lumut", { alreadyPresent: true }),
      offer("CV Lumut"),
    ];
    const preview = folderPreview(files);
    expect(preview.oe).toBe(files[0]);
    expect(preview.vendors).toEqual([{ name: "CV Lumut", formA5: files[1], offer: files[2] }]);
    expect(preview.taken).toEqual([files[2]]);
    expect(preview.missing).toBe(0);
  });

  it("keeps the OE a Pengadaan already has and does not take the folder's", () => {
    const files = [oe("OE.xlsx"), oe("OE revisi.xlsx"), formA5("CV Lumut"), offer("CV Lumut")];
    const preview = folderPreview(files, files[1].id, undefined, true);
    expect(preview.oeKept).toBe(true);
    expect(preview.taken).toEqual([files[2], files[3]]);
    expect(preview.missing).toBe(0);
    // Without an OE in the folder there is nothing to warn about.
    expect(folderPreview([formA5("CV Lumut")], null, undefined, true).oeKept).toBe(false);
    expect(folderPreview(files).oeKept).toBe(false);
  });

  it("offers every OE when there are two, taking the first unless another is chosen", () => {
    const files = [oe("OE.xlsx"), oe("OE revisi.xlsx"), formA5("CV Lumut"), offer("CV Lumut")];
    const first = folderPreview(files);
    expect(first.oeOptions).toEqual([files[0], files[1]]);
    expect(first.oe).toBe(files[0]);
    expect(first.taken).toEqual([files[0], files[2], files[3]]);
    expect(first.unused).toEqual([]);

    const chosen = folderPreview(files, files[1].id);
    expect(chosen.oe).toBe(files[1]);
    expect(chosen.taken).toEqual([files[1], files[2], files[3]]);
    // A choice that is not one of the OE falls back to the first.
    expect(folderPreview(files, files[2].id).oe).toBe(files[0]);
  });

  it("keeps one file per document of a Vendor and leaves out its twins", () => {
    const files = [
      oe(),
      formA5("CV Lumut"),
      offer("CV Lumut"),
      offer("CV Lumut", { name: "Penawaran CV Lumut (1).xlsx", problem: "DUPLICATE" }),
      formA5("cv lumut", { name: "Form A5 CV Lumut salinan.pdf" }),
    ];
    const preview = folderPreview(files);
    expect(preview.vendors).toEqual([{ name: "CV Lumut", formA5: files[1], offer: files[2] }]);
    expect(preview.taken).toEqual([files[0], files[1], files[2]]);
    expect(preview.unused).toEqual([
      { file: files[3], reason: "DUPLICATE" },
      { file: files[4], reason: "DUPLICATE" },
    ]);
  });

  it("takes a Google Sheet like an XLSX", () => {
    const files = [
      oe("OE", { format: "GOOGLE_SHEET" }),
      formA5("CV Lumut"),
      offer("CV Lumut", { name: "Penawaran CV Lumut", format: "GOOGLE_SHEET" }),
    ];
    const preview = folderPreview(files);
    expect(preview.oe).toBe(files[0]);
    expect(preview.vendors).toEqual([{ name: "CV Lumut", formA5: files[1], offer: files[2] }]);
    expect(preview.taken).toEqual(files);
  });

  it("takes nothing from a folder without OE, Form A5 or Rincian Penawaran", () => {
    const files = [
      file({ name: "Perhitungan HEA.xlsx", role: "OTHER" }),
      file({
        name: "Notulen rapat.docx",
        role: "OTHER",
        format: "OTHER",
        problem: "UNSUPPORTED_FORMAT",
      }),
    ];
    expect(folderPreview(files)).toEqual({
      oeOptions: [],
      oe: null,
      vendors: [],
      unknownVendor: [],
      unused: [
        { file: files[0], reason: "NOT_INPUT" },
        { file: files[1], reason: "UNSUPPORTED_FORMAT" },
      ],
      failed: [],
      taken: [],
      missing: 1,
      oeKept: false,
    });
  });

  describe("after Periksa lagi", () => {
    it("counts the documents the Pengadaan already has as present", () => {
      const files = [
        offer("PT Karang Bahari Wiratama", { change: "CHANGED", alreadyPresent: true }),
        formA5("CV Baru Contoh", { change: "NEW" }),
      ];
      const preview = folderPreview(files, null, {
        oe: true,
        vendors: [{ name: "pt karang bahari wiratama", formA5: true, offer: true }],
      });
      expect(preview.oeInProcurement).toBe(true);
      expect(preview.vendors).toEqual([
        {
          name: "PT Karang Bahari Wiratama",
          formA5: null,
          offer: files[0],
          inProcurement: { formA5: true, offer: true },
        },
        {
          name: "CV Baru Contoh",
          formA5: files[1],
          offer: null,
          inProcurement: { formA5: false, offer: false },
        },
      ]);
      // Only the new Vendor lacks its Rincian Penawaran.
      expect(preview.missing).toBe(1);
      expect(preview.taken).toEqual([files[1]]);
    });

    it("does not take a changed OE when the Pengadaan has one", () => {
      const files = [oe("OE.xlsx", { change: "CHANGED" })];
      const preview = folderPreview(files, null, { oe: true, vendors: [] });
      expect(preview.oeKept).toBe(true);
      expect(preview.taken).toEqual([]);
    });

    it("counts a missing OE when neither the folder nor the Pengadaan has one", () => {
      const preview = folderPreview([formA5("CV Baru Contoh"), offer("CV Baru Contoh")], null, {
        oe: false,
        vendors: [],
      });
      expect(preview.oeInProcurement).toBe(false);
      expect(preview.missing).toBe(1);
    });
  });
});
