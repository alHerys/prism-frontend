import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createTestSession } from "../testing/test-session";
import { kopFungsi } from "./historical-upload";
import { SYNTHETIC_HISTORICAL_OE } from "../fixtures/synthetic/historical-oe";
import { workItems } from "../fixtures/synthetic/works";
import { syntheticReading } from "../fixtures/synthetic/price-sheets";
import { parseOwnerEstimate } from "../../owner-estimate/parser";

const file = (name: string, as = name) => {
  const bytes = new Uint8Array(readFileSync(`public/files/${name}`)).buffer;
  return { name: as, size: bytes.byteLength, arrayBuffer: async () => bytes.slice(0) };
};
const progress = () => undefined;
const items2025 = workItems(
  SYNTHETIC_HISTORICAL_OE.find((oe) => oe.period === "2025")!.work.ownerEstimate!.lines,
);

describe("OE Historis upload", () => {
  it("reads the file with the OE reader into a Draft of no Pengadaan", async () => {
    const s = createTestSession(true, false);
    const doc = await s.uploadHistorical(file("OE-Historis-2025.xlsx"), progress);
    expect(doc).toMatchObject({
      kind: "HISTORICAL_OE",
      procurementId: "",
      status: "REVIEW_REQUIRED",
      published: false,
      fixtureId: "history-2025",
    });
    // The kop names "Supply and Distribution Kalimantan", not exactly one of the 15 Fungsi.
    expect(doc.functionName).toBeUndefined();
    expect(doc.period).toBeUndefined();
    expect(s.getState().procurements.map((p) => p.id)).not.toContain(doc.procurementId);
    // Every Item Pekerjaan with a Satuan; Bab and Kelompok carry none.
    expect(doc.historicalItems?.map((item) => [item.description, item.unit])).toEqual(
      items2025.map((item) => [item.description, item.unit]),
    );
    expect(doc.historicalItems?.find((item) => item.description === "Galian tanah")).toEqual(
      expect.objectContaining({ unit: "m³", service: "98000" }),
    );
    const pipe = doc.historicalItems?.find((item) => item.unit === "m" && item.material);
    expect(pipe).toMatchObject({ material: "640000" });
    expect(pipe).not.toHaveProperty("service");
    expect(s.getState().historicalItems).toEqual([]);
  });

  it("reads every synthetic OE Historis again without warnings, the Fungsi from an exact kop", async () => {
    for (const { work, functionName } of SYNTHETIC_HISTORICAL_OE) {
      const { fixtureId, fileName, workUnit, lines } = work.ownerEstimate!;
      const bytes = await file(fileName).arrayBuffer();
      const sheets = await parseOwnerEstimate(bytes);
      expect(sheets).toEqual([syntheticReading(fixtureId)]);
      expect(sheets[0].warnings).toEqual([]);
      const s = createTestSession(true, false);
      const doc = await s.uploadHistorical(file(fileName), progress);
      expect(doc).toMatchObject({ fixtureId, warnings: [] });
      // Only the 2025 kop spells its Fungsi differently.
      expect(doc.functionName).toBe(workUnit === functionName ? functionName : undefined);
      expect(doc.historicalItems?.map((item) => [item.description, item.unit])).toEqual(
        workItems(lines).map((item) => [item.description, item.unit]),
      );
    }
  }, 60_000);

  it("publishes one Referensi Historis per Item from the file once Fungsi and periode are set", async () => {
    const s = createTestSession(true, false);
    const doc = await s.uploadHistorical(file("OE-Historis-2025.xlsx", "OE lama.xlsx"), progress);
    await expect(s.publishHistory(doc.id, doc.revision)).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
    });
    await expect(
      s.setHistoricalMetadata(doc.id, { functionName: "", period: "2025" }, doc.revision),
    ).rejects.toThrow("Pilih Fungsi.");
    await expect(
      s.setHistoricalMetadata(
        doc.id,
        { functionName: "HSSE Kalimantan", period: "" },
        doc.revision,
      ),
    ).rejects.toThrow("Periode harus berupa tahun empat digit.");
    const saved = await s.setHistoricalMetadata(
      doc.id,
      { functionName: "HSSE Kalimantan", period: "2025" },
      doc.revision,
    );
    const confirmed = await s.confirmDocument(doc.id, saved.revision);
    await s.publishHistory(doc.id, confirmed.revision);
    const references = s.getState().historicalItems;
    expect(references).toHaveLength(items2025.length);
    expect(references.map((r) => [r.description, r.unit, r.material, r.service])).toEqual(
      items2025.map((item) => [
        item.description,
        item.unit,
        item.price.material?.toString(),
        item.price.services?.toString(),
      ]),
    );
    for (const reference of references)
      expect(reference).toMatchObject({
        documentId: doc.id,
        documentName: "OE lama.xlsx",
        functionName: "HSSE Kalimantan",
        period: "2025",
      });
    expect(new Set(references.map((r) => r.id)).size).toBe(references.length);

    // A correction takes the document back to Draft; publishing again replaces its references.
    const corrected = await s.setHistoricalMetadata(
      doc.id,
      { functionName: "HSSE Kalimantan", period: "2024" },
      confirmed.revision,
    );
    const reconfirmed = await s.confirmDocument(doc.id, corrected.revision);
    await s.publishHistory(doc.id, reconfirmed.revision);
    expect(s.getState().historicalItems.map((r) => r.period)).toEqual(items2025.map(() => "2024"));
  });

  it("refuses a file whose contents are already in Bank Data OE, whatever its name", async () => {
    const s = createTestSession(true, false);
    await s.uploadHistorical(file("OE-Historis-2024.xlsx"), progress);
    await expect(
      s.uploadHistorical(file("OE-Historis-2024.xlsx", "salinan.xlsx"), progress),
    ).rejects.toMatchObject({ code: "DUPLICATE", message: "Sudah ada di Bank Data OE." });
    expect(s.getState().documents.filter((d) => d.kind === "HISTORICAL_OE")).toHaveLength(1);

    const prepared = createTestSession(true, true);
    await expect(
      prepared.uploadHistorical(file("OE-Historis-2026.xlsx"), progress),
    ).rejects.toMatchObject({ code: "DUPLICATE" });
  });

  it("refuses a file the OE reader does not recognise with the reader's message", async () => {
    const s = createTestSession(true, false);
    await expect(
      s.uploadHistorical(file("Form-A5-Cakra-Embun.pdf", "OE.xlsx"), progress),
    ).rejects.toThrow("Berkas XLSX tidak dapat dibaca. Periksa berkas dan unggah kembali.");
    await expect(s.uploadHistorical(file("Form-A5-Cakra-Embun.pdf"), progress)).rejects.toThrow(
      "Pilih XLSX OE dengan ukuran maksimal 10 MiB.",
    );
    expect(s.getState().documents.some((d) => d.kind === "HISTORICAL_OE")).toBe(false);
  });

  it("takes the Fungsi from the kop only when it is exactly one of the 15 Fungsi", async () => {
    const s = createTestSession(true, false);
    const doc = await s.uploadHistorical(file("OE-Historis-2024.xlsx"), progress);
    expect(doc.functionName).toBe("Asset Operation Kalimantan");
    expect(kopFungsi(["  HSSE Kalimantan "])).toBe("HSSE Kalimantan");
    expect(kopFungsi(["hsse kalimantan", "HSSE"])).toBeUndefined();
    expect(kopFungsi(["HSSE Kalimantan", "IT Kalimantan"])).toBeUndefined();
    expect(kopFungsi(["IT Kalimantan", "IT Kalimantan"])).toBe("IT Kalimantan");
    expect(kopFungsi(undefined)).toBeUndefined();
    // Publication still waits for the Evaluator to save Fungsi and periode and confirm.
    await expect(s.publishHistory(doc.id, doc.revision)).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
    });
    await expect(
      s.setHistoricalMetadata(
        doc.id,
        { functionName: "Asset Operation", period: "2024" },
        doc.revision,
      ),
    ).rejects.toThrow("Pilih Fungsi.");
    const saved = await s.setHistoricalMetadata(
      doc.id,
      { functionName: "asset operation  kalimantan", period: "2024" },
      doc.revision,
    );
    expect(saved.functionName).toBe("Asset Operation Kalimantan");
  });
});

describe("prepared Bank Data OE", () => {
  it("opens with the OE Historis 2022–2026 published and their references available", () => {
    const s = createTestSession(true, true);
    const documents = s.getState().documents.filter((d) => d.kind === "HISTORICAL_OE");
    expect(
      documents.map((d) => [d.name, d.functionName, d.period, d.procurementId, d.published]),
    ).toEqual([
      ["OE-Historis-2024.xlsx", "Asset Operation Kalimantan", "2024", "", true],
      ["OE-Historis-2025.xlsx", "Supply & Distribution Kalimantan", "2025", "", true],
      ["OE-Historis-2026.xlsx", "Asset Operation Kalimantan", "2026", "", true],
      ["OE-Historis-2022-Pompa-Depot.xlsx", "Asset Operation Kalimantan", "2022", "", true],
      [
        "OE-Historis-2022-Gudang-Pelumas.xlsx",
        "Supply & Distribution Kalimantan",
        "2022",
        "",
        true,
      ],
      ["OE-Historis-2023-Fasilitas-Avtur.xlsx", "Aviation Kalimantan", "2023", "", true],
      [
        "OE-Historis-2023-Proteksi-Katodik.xlsx",
        "Distribution Reliability & Engineering Kalimantan",
        "2023",
        "",
        true,
      ],
      ["OE-Historis-2024-Tanggap-Darurat.xlsx", "HSSE Kalimantan", "2024", "", true],
      ["OE-Historis-2025-Revitalisasi-Tangki.xlsx", "Asset Operation Kalimantan", "2025", "", true],
      ["OE-Historis-2025-Bangunan-DPPU.xlsx", "Aviation Kalimantan", "2025", "", true],
      [
        "OE-Historis-2026-Manifold-Dermaga.xlsx",
        "Distribution Reliability & Engineering Kalimantan",
        "2026",
        "",
        true,
      ],
    ]);
    // The confirmed OE Pengadaan of the example data are in Bank Data OE too; these are the others.
    const references = s
      .getState()
      .historicalItems.filter((r) => documents.some((d) => d.id === r.documentId));
    const count = SYNTHETIC_HISTORICAL_OE.reduce(
      (sum, oe) => sum + workItems(oe.work.ownerEstimate!.lines).length,
      0,
    );
    expect(references).toHaveLength(count);
    expect(count).toBe(801);
    expect(
      references.filter((r) => /galian tanah/i.test(r.description)).map((r) => r.unit),
    ).toEqual(["m³", "m³", "m³", "m³"]);
    expect(references.find((r) => r.description === "Pengecatan tangki")).toMatchObject({
      unit: "m²",
      material: "60000",
      service: "30000",
      period: "2025",
      functionName: "Supply & Distribution Kalimantan",
      documentName: "OE-Historis-2025.xlsx",
    });
  });
});
