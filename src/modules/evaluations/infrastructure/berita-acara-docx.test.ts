// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { writeBeritaAcara } from "./berita-acara-docx";
import { buildBeritaAcara } from "../application/berita-acara";
import type { ResultRow, Snapshot } from "../domain/models";

const logo = () =>
  readFile(new URL("../../../../public/logos/pertamina-patra-niaga.png", import.meta.url));

const procurement = {
  name: "Perbaikan Sistem Proteksi Kebakaran",
  functionName: "HSSE Kalimantan",
};

/** Synthetic Vendors of "Perbaikan Sistem Proteksi Kebakaran", the last two made up. */
const VENDORS: [string, string, number, string?][] = [
  ["PT Lembayung Saka Hidranindo", "7049274317.0042", 2, "0.36009681881"],
  ["CV Tirta Pualam Sejati", "7049274317.0042", 2],
  ["PT Arunika Pelita Safetindo", "6944439253.8252", 1, "0.34281471004"],
  ["PT Sigap Rimbawan Proteksi Kebakaran", "7142732506.9310", 4, "0.35150684931"],
  ["PT Cakra Embun Instalasi Pemadam Api", "7152779612.7212", 5, "0.49550335570"],
  ["PT Gemintang Rasa Teknik Pemadam", "8115000000", 6, "0.23271820448"],
  ["PT Kayu Ara Teknindo", "9876543210.6", 7, "0.3012"],
  ["PT Sungai Lebar Rekatama", "10234567890.4", 8, "0.4123"],
];

function content(count: number, functionName = procurement.functionName) {
  const rows: ResultRow[] = VENDORS.slice(0, count).map(([vendorName, hea, rank, tkdn]) => ({
    vendorName,
    hea,
    rank,
    calculation: {
      total: "0",
      tkdnCombined: tkdn,
      kpb: "0",
      kpj: "0",
      heGoods: "0",
      heServices: "0",
      heCombined: "0",
    },
  }));
  const snapshot: Snapshot = {
    id: "eval",
    procurementId: "proc",
    module: "HEA",
    createdAt: "",
    status: "COMPLETE",
    rows,
    excluded: [],
    inputs: {},
    policy: "",
    actor: null,
  };
  return buildBeritaAcara(snapshot, { ...procurement, functionName });
}

/** The visible text of `word/document.xml`, paragraph by paragraph. */
async function open(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")!.async("string");
  const paragraphs = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => m[0]);
  const text = (p: string) =>
    [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join("");
  return {
    zip,
    xml,
    texts: paragraphs.map(text),
    /** The font size, in half-points, of each paragraph whose text is `value`. */
    sizes: (value: string) =>
      paragraphs
        .filter((p) => text(p) === value)
        .map((p) => Number(/<w:sz w:val="(\d+)"\/>/.exec(p)?.[1])),
  };
}

/** One portrait section and no landscape page. */
function expectPortrait(xml: string) {
  expect(xml.match(/<w:sectPr/g)).toHaveLength(1);
  expect(xml).toMatch(/<w:pgSz w:w="11906" w:h="16838"/);
  expect(xml).not.toContain('w:orient="landscape"');
}

describe("Berita Acara Word file", () => {
  it("holds the F-03 with the values PRISM fills", async () => {
    const { zip, xml, texts, sizes } = await open(await writeBeritaAcara(content(3), await logo()));
    const text = texts.join("\n");
    expect(texts).toContain("BERITA ACARA");
    expect(texts).toContain("REKAPITULASI HASIL EVALUASI DOKUMEN PENAWARAN");
    expect(texts).toContain("Perbaikan Sistem Proteksi Kebakaran");
    expect(text).toContain("Fungsi Peminta Pengadaan (FPP) - HSSE Kalimantan telah melaksanakan");
    expect(text).toContain("dilaksanakan oleh FPP - HSSE Kalimantan dengan hasil");
    for (const [name] of VENDORS.slice(0, 3))
      // Administrasi, Teknis, Rincian TKDN dan Komersial, Rekapitulasi.
      expect(texts.filter((p) => p === name)).toHaveLength(4);
    // Komitmen TKDN in both the Rincian and the Rekapitulasi; none for CV Tirta.
    expect(texts.filter((p) => p === "36,01%")).toHaveLength(2);
    expect(texts.filter((p) => p === "Rp7.049.274.317,00")).toHaveLength(2);
    expect(texts).toContain("Rp6.944.439.254,00");
    expect(texts.filter((p) => p === "2 (Seri)")).toHaveLength(2);
    expect(text).toContain("Akta Pendirian Perusahaan");
    expectPortrait(xml);
    // Three Vendors: the tables with a column per Vendor at 9 pt; the logo in the header.
    expect(sizes("Rp6.944.439.254,00")).toEqual([18]);
    expect(sizes("34,28%")).toEqual([18, 18]);
    expect(Object.keys(zip.files).some((name) => name.startsWith("word/media/"))).toBe(true);
  });

  it("leaves dots where the Pengadaan has no Fungsi", async () => {
    const { texts } = await open(await writeBeritaAcara(content(3, ""), await logo()));
    expect(texts.join("\n")).toContain("Fungsi Peminta Pengadaan (FPP) - ………………… telah");
  });

  it("sets six Vendors at 6 pt with each HEA on one line, other tables unchanged", async () => {
    const { xml, texts, sizes } = await open(await writeBeritaAcara(content(6), await logo()));
    expect(sizes("Rp8.115.000.000,00")).toEqual([12]);
    expect(sizes("49,55%")).toEqual([12, 12]);
    expect(sizes("Peringkat")).toEqual([12]);
    expect(texts).not.toContain("Rp");
    // Administrasi keeps its 10 pt.
    expect(sizes("NAMA PESERTA PEMILIHAN")[0]).toBe(20);
    expectPortrait(xml);
  });

  it("sets eight Vendors at 5 pt with Rp on a line of its own", async () => {
    const { xml, texts, sizes } = await open(await writeBeritaAcara(content(8), await logo()));
    expect(texts.filter((p) => p === "Rp")).toHaveLength(8);
    expect(sizes("10.234.567.890,00")).toEqual([10]);
    expect(texts[texts.indexOf("10.234.567.890,00") - 1]).toBe("Rp");
    expect(sizes("41,23%")).toEqual([10, 10]);
    expectPortrait(xml);
  });
});
