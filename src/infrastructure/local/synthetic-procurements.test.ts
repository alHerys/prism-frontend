import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { createTestApplication } from "../../testing/application";
import { createLocalRuntime } from "./runtime";
import { createTestSession } from "./testing/test-session";
import { SYNTHETIC_PROCUREMENTS } from "./fixtures/synthetic/data";
import type { WhatIfWorkspace } from "../../modules/hea/application/what-if";

function openSession() {
  const runtime = createLocalRuntime(true, true);
  const session = createTestSession(true, true, runtime);
  const whatIf = createTestApplication(runtime).hea.commands.whatIf;
  const open = (procurementId: string): WhatIfWorkspace => {
    const opened = whatIf.open(session.getState().snapshots, procurementId);
    if (opened.status !== "ready") throw new Error(`What-if ${procurementId}: ${opened.status}`);
    return opened.workspace;
  };
  const latestHEA = (procurementId: string) =>
    session
      .getState()
      .snapshots.find((s) => s.module === "HEA" && s.procurementId === procurementId)!;
  const formA5 = (vendorId: string) =>
    session.getState().documents.find((d) => d.kind === "FORM_A5" && d.vendorId === vendorId)!;
  return { session, whatIf, open, latestHEA, formA5 };
}

// Pengadaan 1–4; Pengadaan 5 is still running and has its own tests.
const ids = SYNTHETIC_PROCUREMENTS.filter((procurement) => procurement.preferences).map(
  (procurement) => procurement.id,
);

describe("synthetic standard-mode Pengadaan", () => {
  it("are ready for evaluation with their Vendors, confirmed Form A5 and Preferensi", () => {
    expect(ids).toHaveLength(4);
    const { session } = openSession();
    const state = session.getState();
    const listed = ids.map((id) => state.procurements.find((p) => p.id === id)!);
    expect(listed.map((p) => [p.name, p.number, p.functionName])).toEqual([
      [
        "Penggantian Pipa Penyalur BBM Terminal",
        "PRC-2026-009",
        "Supply & Distribution Kalimantan",
      ],
      ["Pemeliharaan Tangki Timbun", "PRC-2026-014", "Asset Operation Kalimantan"],
      [
        "Pengadaan dan Pemasangan Genset",
        "PRC-2026-021",
        "Distribution Reliability & Engineering Kalimantan",
      ],
      ["Perbaikan Sistem Proteksi Kebakaran", "PRC-2026-027", "HSSE Kalimantan"],
    ]);
    expect(listed.map((p) => state.vendors.filter((v) => v.procurementId === p.id).length)).toEqual(
      [4, 3, 2, 6],
    );
    expect(listed.every((p) => p.preferenceConfirmed)).toBe(true);
    // Preferensi is an input per Pengadaan.
    expect(new Set(listed.map((p) => JSON.stringify(p.preferences))).size).toBe(4);
    const documents = state.documents.filter(
      (d) => ids.includes(d.procurementId) && d.kind === "FORM_A5",
    );
    expect(documents).toHaveLength(15);
    for (const document of documents) {
      expect(document.status).toBe("CONFIRMED");
      const { hpb, hpj, knb, tkdn_barang, tkdn_jasa } = document.reviewed!;
      const offer = new Decimal(hpb).plus(hpj).plus(knb);
      expect(offer.gte(1e9) && offer.lte(15e9)).toBe(true);
      expect(new Decimal(tkdn_barang).gte(0.2) && new Decimal(tkdn_barang).lte(0.6)).toBe(true);
      // TKDN Jasa has no ratio when HPJ is Rp0.
      if (hpj !== "0")
        expect(new Decimal(tkdn_jasa).gte(0.2) && new Decimal(tkdn_jasa).lte(0.6)).toBe(true);
    }
  });

  it("calculates HEA and Peringkat Vendor that match the Python Decimal oracle", () => {
    const { latestHEA } = openSession();
    const rows = (id: string) => latestHEA(id).rows.map((r) => [r.vendorName, r.rank, r.hea]);
    // Expected values from scripts/hea-oracle.py (Python Decimal, precision 50; trailing zeros dropped).
    expect(rows("proc-pipa-penyalur")).toEqual([
      ["CV Lintang Pesisir Mekanikal", 1, "5756453829.0358473223356393014367955106187412316772"],
      ["PT Tanjung Arus Pipindo", 2, "5784728896.9260045564662973488776589527837003892087"],
      ["PT Bumi Kenanga Rekayasa", 3, "6145076415.7952872621662279952139914754159099626311"],
      ["PT Selat Baruna Konstruksi", 4, "6245764621.0756503316594830370066250156339387194739"],
    ]);
    expect(rows("proc-tangki-timbun")).toEqual([
      ["PT Sungai Lebar Rekatama", 1, "5735000000"],
      ["PT Kayu Ara Teknindo", 1, "5735000000"],
      ["CV Bukit Lumpang Mandiri", 3, "6037894924.6611040939846270149456968319630372210301"],
    ]);
    expect(rows("proc-genset")).toEqual([
      ["PT Daya Lentera Kencana", 1, "3775538461.5384615384615384615384615384615384615385"],
      ["PT Rimba Arus Elektrindo", 2, "3857040978.9252856989374996465871629148359881705655"],
    ]);
    expect(rows("proc-proteksi-kebakaran")).toEqual([
      ["PT Arunika Pelita Safetindo", 1, "6944439253.825231151322150739039622659683163944617"],
      ["PT Lembayung Saka Hidranindo", 2, "7049274317.0042392840320301460197833254828073480923"],
      [
        "PT Sigap Rimbawan Proteksi Kebakaran dan Rekayasa Keselamatan Industri",
        3,
        "7142732506.9310208255747279315705781860528353638712",
      ],
      [
        "PT Cakra Embun Instalasi Pemadam Api dan Sistem Alarm Kebakaran Terpadu",
        4,
        "7152779612.7212362480563824324150351245846344425483",
      ],
      ["CV Tirta Pualam Sejati", 5, "7365622296.9726093224411340701585776069197501201346"],
      ["PT Gemintang Rasa Teknik Pemadam", 6, "8115000000"],
    ]);
  });

  it("shows Seri at the Titik Awal, so the third Vendor cannot reach Peringkat 2", () => {
    const { open, whatIf } = openSession();
    const workspace = open("proc-tangki-timbun");
    expect(workspace.titikAwal.results.map((r) => [r.vendorId, r.rank, r.tied])).toEqual([
      ["vendor-sungai-lebar", 1, true],
      ["vendor-kayu-ara", 1, true],
      ["vendor-bukit-lumpang", 3, false],
    ]);
    expect(whatIf.target(workspace, "vendor-bukit-lumpang", 2)).toEqual({
      status: "unreachable",
      reason: "tied",
    });
    expect(whatIf.target(workspace, "vendor-bukit-lumpang", 1).status).toBe("reachable");
  });

  it("gives Preferensi at the TKDN thresholds and not just below them", () => {
    const { latestHEA, open, whatIf } = openSession();
    const calculation = (procurementId: string, vendorId: string) =>
      latestHEA(procurementId).rows.find((r) => r.vendorId === vendorId)!.calculation!;
    // TKDN Barang 24,9%: no Preferensi Barang.
    expect(calculation("proc-tangki-timbun", "vendor-sungai-lebar").kpb).toBe("0");
    // TKDN Jasa exactly 30%: Preferensi Jasa 30% × 8%.
    expect(calculation("proc-proteksi-kebakaran", "vendor-lembayung-saka").kpj).toBe("0.024");

    // Moving Biaya Dalam Negeri Barang above 25% brings Preferensi Barang in What-if.
    const workspace = open("proc-tangki-timbun");
    const preference = (w: WhatIfWorkspace) =>
      w.results.find((r) => r.vendorId === "vendor-sungai-lebar")!.preference;
    expect(preference(workspace)).toEqual({ goods: false, services: false });
    const edited = whatIf.edit(workspace, {
      vendorId: "vendor-sungai-lebar",
      cell: { kind: "line", section: "goods", index: 0, column: "domestic" },
      text: "Rp420.000.000",
    });
    if ("error" in edited) throw new Error(edited.error);
    expect(preference(edited.workspace)).toEqual({ goods: true, services: false });
    expect(edited.workspace.results[0].vendorId).toBe("vendor-sungai-lebar");
  });

  it("locks the Jasa figures of a Vendor whose HPJ is Rp0", () => {
    const { open, formA5 } = openSession();
    expect(formA5("vendor-daya-lentera").reviewed!.hpj).toBe("0");
    const vendor = open("proc-genset").vendors.find((v) => v.id === "vendor-daya-lentera")!;
    expect(vendor.locked).toEqual(
      expect.arrayContaining([
        "subtotal:services:domestic",
        "subtotal:services:foreign",
        "subtotal:services:total",
      ]),
    );
    expect(vendor.locked.some((key) => key.startsWith("subtotal:goods"))).toBe(false);
  });

  it("splits HPB and HPJ by TKDN for a Form A5 without Komponen Biaya", () => {
    const { open, formA5 } = openSession();
    expect(formA5("vendor-rimba-arus").reviewed!.komponen_biaya).toBeUndefined();
    const { form } = open("proc-genset").vendors.find((v) => v.id === "vendor-rimba-arus")!;
    expect(form.withoutComponents).toBe(true);
    // 28% of HPB and 42% of HPJ are Biaya Dalam Negeri.
    expect(form.goodsTotal).toEqual({
      domestic: "1041600000",
      foreign: "2678400000",
      total: "3720000000",
    });
    expect(form.servicesTotal.domestic).toBe("88200000");
  });

  it("keeps an acknowledged printed difference above Rp5 out of the HEA figures", () => {
    const { formA5, latestHEA } = openSession();
    const document = formA5("vendor-arunika-pelita");
    expect(document.acknowledged).toBe(true);
    expect(document.warnings).toEqual([
      "Biaya Total sub jumlah Jasa: tercetak Rp3.020.010.000, hasil hitung Rp3.020.000.000.",
      "Biaya Total jumlah barang dan jasa: tercetak Rp7.070.010.000, hasil hitung Rp7.070.000.000.",
      "Jumlah Nilai Penawaran: tercetak Rp7.220.010.000, hasil hitung Rp7.220.000.000.",
    ]);
    expect(document.candidate!.hpj).toBe("3020010000");
    expect(document.reviewed!.hpj).toBe("3020000000");
    const row = latestHEA("proc-proteksi-kebakaran").rows.find(
      (r) => r.vendorId === "vendor-arunika-pelita",
    )!;
    expect(row.calculation!.total).toBe("7070000000");
  });

  it("keeps long Vendor names whole", () => {
    const { session, open } = openSession();
    const long = session
      .getState()
      .vendors.filter((v) => v.procurementId === "proc-proteksi-kebakaran" && v.name.length > 60);
    expect(long).toHaveLength(2);
    const names = open("proc-proteksi-kebakaran").results.map((r) => r.vendorName);
    for (const vendor of long) expect(names).toContain(vendor.name);
  });

  it("opens What-if on each of them with no change at the Titik Awal", () => {
    const { session, whatIf, open } = openSession();
    const entries = whatIf.entries(session.getState().procurements, session.getState().snapshots);
    expect(ids.map((id) => entries.find((e) => e.procurement.id === id)!.status)).toEqual([
      "ready",
      "ready",
      "ready",
      "ready",
    ]);
    for (const id of ids) {
      const workspace = open(id);
      expect(workspace.results.map((r) => [r.vendorId, r.rank, r.hea])).toEqual(
        workspace.titikAwal.results.map((r) => [r.vendorId, r.rank, r.hea]),
      );
      expect(workspace.results.every((r) => r.heaChange === "0")).toBe(true);
    }
  });
});
