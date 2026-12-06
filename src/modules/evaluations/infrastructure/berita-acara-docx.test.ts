// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { writeBeritaAcara } from "./berita-acara-docx";
import type { BeritaAcara } from "../application/berita-acara";

const logo = () =>
  readFile(new URL("../../../../public/logos/pertamina-patra-niaga.png", import.meta.url));

const content: BeritaAcara = {
  workName: "Perbaikan Sistem Proteksi Kebakaran",
  functionName: "HSSE Kalimantan",
  vendors: [
    {
      name: "PT Lembayung Saka Hidranindo",
      tkdn: "36,01%",
      hea: "Rp7.049.274.317,00",
      rank: "2 (Seri)",
    },
    { name: "CV Tirta Pualam Sejati", tkdn: "", hea: "Rp7.049.274.317,00", rank: "2 (Seri)" },
    { name: "PT Arunika Pelita Safetindo", tkdn: "34,28%", hea: "Rp6.944.439.254,00", rank: "1" },
  ],
};

/** The visible text of `word/document.xml`, paragraph by paragraph. */
async function open(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")!.async("string");
  const paragraphs = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) =>
    [...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(""),
  );
  return { zip, xml, paragraphs, text: paragraphs.join("\n") };
}

describe("Berita Acara Word file", () => {
  it("holds the F-03 with the values PRISM fills", async () => {
    const { zip, xml, paragraphs, text } = await open(
      await writeBeritaAcara(content, await logo()),
    );
    expect(paragraphs).toContain("BERITA ACARA");
    expect(paragraphs).toContain("REKAPITULASI HASIL EVALUASI DOKUMEN PENAWARAN");
    expect(paragraphs).toContain("Perbaikan Sistem Proteksi Kebakaran");
    expect(text).toContain("Fungsi Peminta Pengadaan (FPP) - HSSE Kalimantan telah melaksanakan");
    expect(text).toContain("dilaksanakan oleh FPP - HSSE Kalimantan dengan hasil");
    for (const vendor of content.vendors)
      // Administrasi, Teknis, Rincian TKDN dan Komersial, Rekapitulasi.
      expect(paragraphs.filter((p) => p === vendor.name)).toHaveLength(4);
    // Komitmen TKDN in both the Rincian and the Rekapitulasi.
    expect(paragraphs.filter((p) => p === "36,01%")).toHaveLength(2);
    expect(paragraphs.filter((p) => p === "Rp7.049.274.317,00")).toHaveLength(2);
    expect(paragraphs).toContain("Rp6.944.439.254,00");
    expect(paragraphs.filter((p) => p === "2 (Seri)")).toHaveLength(2);
    expect(text).toContain("Akta Pendirian Perusahaan");
    // One portrait section, no landscape page.
    expect(xml.match(/<w:sectPr/g)).toHaveLength(1);
    expect(xml).toMatch(/<w:pgSz w:w="11906" w:h="16838"/);
    expect(xml).not.toContain('w:orient="landscape"');
    // The vendor tables at 9 pt, and the logo in the header.
    expect(xml).toMatch(
      /<w:sz w:val="18"\/><w:szCs w:val="18"\/><\/w:rPr><w:t xml:space="preserve">Rp6\.944\.439\.254,00/,
    );
    expect(Object.keys(zip.files).some((name) => name.startsWith("word/media/"))).toBe(true);
  });

  it("leaves dots where the Pengadaan has no Fungsi", async () => {
    const { text } = await open(
      await writeBeritaAcara({ ...content, functionName: undefined }, await logo()),
    );
    expect(text).toContain("Fungsi Peminta Pengadaan (FPP) - ………………… telah");
  });
});
