import { expect } from "@playwright/test";
import type { BrowserContext } from "@playwright/test";

/** Pengadaan 1: four Vendors, HEA and Harga Timpang per Bab on an OE of Bab I–IV. */
export const PIPELINE = {
  id: "proc-pipa-penyalur",
  name: "Penggantian Pipa Penyalur BBM Terminal",
  number: "PRC-2026-009",
  oe: "OE-Penggantian-Pipa-Penyalur.xlsx",
  vendors: {
    tanjung: {
      id: "vendor-tanjung-arus",
      name: "PT Tanjung Arus Pipindo",
      a5: "Form-A5-Tanjung-Arus-Pipindo.pdf",
      offer: "Penawaran-Tanjung-Arus-Pipindo.xlsx",
    },
    selat: {
      id: "vendor-selat-baruna",
      name: "PT Selat Baruna Konstruksi",
      a5: "Form-A5-Selat-Baruna-Konstruksi.pdf",
      offer: "Penawaran-Selat-Baruna-Konstruksi.xlsx",
    },
    lintang: {
      id: "vendor-lintang-pesisir",
      name: "CV Lintang Pesisir Mekanikal",
      a5: "Form-A5-Lintang-Pesisir-Mekanikal.pdf",
      offer: "Penawaran-Lintang-Pesisir-Mekanikal.xlsx",
    },
    bumi: {
      id: "vendor-bumi-kenanga",
      name: "PT Bumi Kenanga Rekayasa",
      a5: "Form-A5-Bumi-Kenanga-Rekayasa.pdf",
      offer: "Penawaran-Bumi-Kenanga-Rekayasa.xlsx",
    },
  },
} as const;

/** Pengadaan 2: two Vendors Seri at the Titik Awal, one TKDN Barang of 24,9%. */
export const TANK = {
  id: "proc-tangki-timbun",
  name: "Pemeliharaan Tangki Timbun",
  number: "PRC-2026-014",
  vendors: {
    sungai: {
      id: "vendor-sungai-lebar",
      name: "PT Sungai Lebar Rekatama",
      a5: "Form-A5-Sungai-Lebar-Rekatama.pdf",
    },
    kayu: {
      id: "vendor-kayu-ara",
      name: "PT Kayu Ara Teknindo",
      a5: "Form-A5-Kayu-Ara-Teknindo.pdf",
    },
    bukit: {
      id: "vendor-bukit-lumpang",
      name: "CV Bukit Lumpang Mandiri",
      a5: "Form-A5-Bukit-Lumpang-Mandiri.pdf",
    },
  },
} as const;

export const GENSET = {
  id: "proc-genset",
  name: "Pengadaan dan Pemasangan Genset",
  number: "PRC-2026-021",
} as const;

/** Pengadaan 4: six Vendors, two with long names. */
export const FIRE = {
  id: "proc-proteksi-kebakaran",
  name: "Perbaikan Sistem Proteksi Kebakaran",
  number: "PRC-2026-027",
  longVendor: "PT Sigap Rimbawan Proteksi Kebakaran dan Rekayasa Keselamatan Industri",
} as const;

/**
 * Pengadaan 5, still running: two Form A5, the OE and two Penawaran uploaded and not reviewed. The
 * reading of Lumut's Form A5 gives TKDN Jasa 21,6% where the file prints 31,6%.
 */
export const JETTY = {
  id: "proc-dermaga",
  name: "Perbaikan Dermaga dan Pengecatan",
  number: "PRC-2026-033",
  oe: "OE-Perbaikan-Dermaga.xlsx",
  vendors: {
    karang: {
      id: "vendor-karang-bahari",
      name: "PT Karang Bahari Wiratama",
      a5: "Form-A5-Karang-Bahari-Wiratama.pdf",
      offer: "Penawaran-Karang-Bahari-Wiratama.xlsx",
    },
    lumut: {
      id: "vendor-lumut-samudra",
      name: "CV Lumut Samudra Catindo",
      a5: "Form-A5-Lumut-Samudra-Catindo.pdf",
      offer: "Penawaran-Lumut-Samudra-Catindo.xlsx",
    },
  },
} as const;

/** The Pengadaan that holds the historical OE of Bank Data OE. */
export const BANK_PROCUREMENT = { id: "proc-tank", name: "Pengecatan Tangki Penyimpanan" } as const;

/** Every synthetic Pengadaan, in list order. */
export const SYNTHETIC = [PIPELINE, TANK, GENSET, FIRE, JETTY] as const;

/**
 * The review route of a document, read from the links the app shows, so a test never depends on
 * the order in which the seed numbers documents. A separate page leaves the caller's page and its
 * in-memory session untouched; every page starts from the same seeded state. Without `vendorId`
 * the document is the OE.
 */
export async function reviewPath(
  context: BrowserContext,
  procurementId: string,
  file: string,
  vendorId?: string,
) {
  const probe = await context.newPage();
  try {
    await probe.goto(
      `/pengadaan/${procurementId}?tab=ringkasan${vendorId ? `&vendor=${vendorId}` : ""}`,
    );
    const scope = vendorId
      ? probe.getByRole("dialog", { name: "Pilih Dokumen", exact: true })
      : probe.locator(".owner-estimate-document");
    await expect(scope).toContainText(file);
    const link = scope.locator('a[href*="/review/"]');
    const match = vendorId ? link.filter({ hasText: file }) : link;
    await expect(match).toHaveCount(1);
    return (await match.getAttribute("href"))!;
  } finally {
    await probe.close();
  }
}
