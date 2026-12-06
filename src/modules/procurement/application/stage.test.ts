// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import type { ProcurementData } from "./queries";
import { nextWorkStage, procurementWorkStages, workStageList } from "./stage";
import type { WorkStageDraft } from "./stage";

const document = (patch: Partial<DocumentRecord>): DocumentRecord => ({
  id: "d",
  procurementId: "p1",
  sourceId: "s",
  name: "Berkas",
  kind: "FORM_A5",
  uploadedAt: "2026-11-01T00:00:00.000Z",
  revision: 1,
  status: "REVIEW_REQUIRED",
  warnings: [],
  acknowledged: false,
  sources: [],
  groups: [],
  pairs: [],
  published: false,
  ...patch,
});

const confirmed = (patch: Partial<DocumentRecord>) => document({ status: "CONFIRMED", ...patch });

const hea = (status: Snapshot["status"], createdAt: string, procurementId = "p1") =>
  ({ id: createdAt, procurementId, module: "HEA", status, createdAt }) as Snapshot;

const vendor = (id: string, name = `PT ${id}`) => ({ id, procurementId: "p1", name });

function data(patch: Partial<ProcurementData>): ProcurementData {
  return {
    procurements: [
      {
        id: "p1",
        name: "Pengadaan",
        number: "PRC-1",
        functionName: "Sepinggan Group",
        category: "Jasa",
        createdAt: "2026-11-01T00:00:00.000Z",
        preferenceRevision: 0,
        preferenceConfirmed: false,
      },
    ],
    vendors: [],
    documents: [],
    snapshots: [],
    events: [],
    ...patch,
  };
}

const draft = (patch: Partial<WorkStageDraft>): WorkStageDraft => ({
  procurementId: "p1",
  kind: "FORM_A5",
  failed: false,
  ...patch,
});

/** Two Vendor with every document confirmed, and a confirmed OE. */
const complete = () =>
  data({
    vendors: [vendor("v1"), vendor("v2")],
    documents: [
      confirmed({ id: "oe", kind: "OE" }),
      confirmed({ id: "a1", vendorId: "v1" }),
      confirmed({ id: "a2", vendorId: "v2" }),
      confirmed({ id: "o1", kind: "OFFER", vendorId: "v1" }),
      confirmed({ id: "o2", kind: "OFFER", vendorId: "v2" }),
    ],
  });

describe("Tahap Kerja", () => {
  it("of an empty Pengadaan: nothing yet, HEA and Harga Timpang locked by their conditions", () => {
    expect(procurementWorkStages(data({}), "p1")).toEqual({
      documents: {
        status: "todo",
        note: "Belum ada dokumen",
        oe: { status: "todo", note: "Belum ada" },
        vendors: { status: "todo", note: "Belum ada" },
      },
      hea: { status: "locked", note: "Butuh Form A5 terkonfirmasi" },
      priceDeviation: { status: "locked", note: "Butuh OE terkonfirmasi" },
      whatIf: { open: false, note: "Butuh Hasil Evaluasi HEA" },
      beritaAcara: { open: false, note: "Butuh Hasil Evaluasi HEA" },
    });
  });

  it("of a Folder Pengadaan taken with every document still a Draft", () => {
    const stages = procurementWorkStages(data({}), "p1", {
      driveDrafts: [
        draft({ kind: "OE" }),
        draft({ vendorName: "PT A" }),
        draft({ kind: "OFFER", vendorName: "PT A" }),
        draft({ vendorName: "PT B" }),
        draft({ kind: "OFFER", vendorName: "PT B" }),
        draft({ procurementId: "p2", kind: "OE" }),
      ],
    });
    expect(stages.documents).toEqual({
      status: "pending",
      note: "5 dari 5 perlu diperiksa",
      oe: { status: "pending", note: "Perlu diperiksa" },
      vendors: { status: "pending", note: "4 perlu diperiksa" },
    });
    expect(stages.hea.status).toBe("locked");
    expect(stages.priceDeviation.status).toBe("locked");
  });

  it("locks only Harga Timpang when the OE failed to be read; HEA stays open", () => {
    const base = complete();
    const stages = procurementWorkStages(
      { ...base, documents: base.documents.filter((d) => d.kind !== "OE") },
      "p1",
      { driveDrafts: [draft({ kind: "OE", failed: true })] },
    );
    expect(stages.documents).toMatchObject({
      status: "error",
      note: "Gagal dibaca",
      oe: { status: "error", note: "Gagal dibaca" },
      vendors: { status: "done", note: "2 vendor" },
    });
    expect(stages.hea).toEqual({ status: "todo", note: "Isi Preferensi" });
    expect(stages.priceDeviation).toEqual({ status: "locked", note: "Butuh OE terkonfirmasi" });
  });

  it("lets HEA run on part of the Form A5; its Peringkat Parsial locks What-if", () => {
    const partly = data({
      vendors: [vendor("v1"), vendor("v2")],
      documents: [confirmed({ id: "a1", vendorId: "v1" }), document({ id: "a2", vendorId: "v2" })],
    });
    expect(procurementWorkStages(partly, "p1").hea).toEqual({
      status: "todo",
      note: "Isi Preferensi",
    });
    const evaluated = procurementWorkStages(
      { ...partly, snapshots: [hea("PARTIAL", "2026-11-02T00:00:00.000Z")] },
      "p1",
    );
    expect(evaluated.hea).toEqual({ status: "pending", note: "Peringkat Parsial" });
    expect(evaluated.whatIf).toEqual({ open: false, note: "Peringkat Parsial" });
    expect(evaluated.beritaAcara).toEqual({ open: false, note: "Peringkat Parsial" });
  });

  it("opens What-if only from the latest Hasil Evaluasi HEA when it is complete", () => {
    const later = procurementWorkStages(
      {
        ...complete(),
        snapshots: [
          hea("COMPLETE", "2026-11-02T00:00:00.000Z"),
          hea("PARTIAL", "2026-11-03T00:00:00.000Z"),
          hea("COMPLETE", "2026-11-04T00:00:00.000Z", "p2"),
        ],
      },
      "p1",
    );
    expect(later.whatIf).toEqual({ open: false, note: "Peringkat Parsial" });
    expect(later.beritaAcara).toEqual({ open: false, note: "Peringkat Parsial" });
    const done = procurementWorkStages(
      { ...complete(), snapshots: [hea("COMPLETE", "2026-11-02T00:00:00.000Z")] },
      "p1",
    );
    expect(done.hea).toEqual({ status: "done", note: "Hasil lengkap" });
    expect(done.whatIf).toEqual({ open: true });
    expect(done.beritaAcara).toEqual({ open: true });
  });

  it("keeps What-if closed when the What-if page cannot start from the complete result", () => {
    const input = { ...complete(), snapshots: [hea("COMPLETE", "2026-11-02T00:00:00.000Z")] };
    const unreadable = procurementWorkStages(input, "p1", { whatIfReady: ["p2"] });
    expect(unreadable.hea).toEqual({ status: "done", note: "Hasil lengkap" });
    expect(unreadable.whatIf).toEqual({ open: false, note: "Butuh Hasil Evaluasi HEA" });
    // Berita Acara reads only the saved values, so the What-if page's own condition does not apply.
    expect(unreadable.beritaAcara).toEqual({ open: true });
    expect(procurementWorkStages(input, "p1", { whatIfReady: ["p1"] }).whatIf).toEqual({
      open: true,
    });
  });

  it("locks Harga Timpang while the OE is a Draft in OE Workspace", () => {
    const base = complete();
    const stages = procurementWorkStages(
      { ...base, documents: base.documents.filter((d) => d.kind !== "OE") },
      "p1",
      { oeWorkspaceDrafts: ["p1"] },
    );
    expect(stages.documents.oe).toEqual({ status: "pending", note: "Draft di OE Workspace" });
    expect(stages.documents).toMatchObject({ status: "pending", note: "Draft di OE Workspace" });
    expect(stages.priceDeviation).toEqual({ status: "locked", note: "Butuh OE terkonfirmasi" });
  });

  it("counts Harga Timpang by Vendor, without a warning while only some are ready", () => {
    const base = complete();
    const vendors = [...base.vendors, vendor("v3")];
    const offers = (...documents: DocumentRecord[]) =>
      procurementWorkStages({ ...base, vendors, documents }, "p1").priceDeviation;
    const oe = confirmed({ id: "oe", kind: "OE" });
    expect(offers(oe, document({ id: "o1", kind: "OFFER", vendorId: "v1" }))).toEqual({
      status: "locked",
      note: "Butuh Rincian Penawaran terkonfirmasi",
    });
    expect(
      offers(
        oe,
        confirmed({ id: "o1", kind: "OFFER", vendorId: "v1" }),
        confirmed({ id: "o2", kind: "OFFER", vendorId: "v2" }),
        document({ id: "o3", kind: "OFFER", vendorId: "v3" }),
      ),
    ).toEqual({ status: "todo", note: "2 dari 3 vendor" });
    expect(
      offers(
        oe,
        confirmed({ id: "o1", kind: "OFFER", vendorId: "v1" }),
        confirmed({ id: "o2", kind: "OFFER", vendorId: "v2" }),
        confirmed({ id: "o3", kind: "OFFER", vendorId: "v3" }),
      ),
    ).toEqual({ status: "done", note: "3 dari 3 vendor" });
    expect(
      offers(
        document({ id: "oe", kind: "OE" }),
        confirmed({ id: "o1", kind: "OFFER", vendorId: "v1" }),
      ),
    ).toEqual({ status: "locked", note: "Butuh OE terkonfirmasi" });
  });

  it("reads the newest current OE and Rincian Penawaran, as Harga Timpang does", () => {
    const base = complete();
    const later = "2026-11-03T00:00:00.000Z";
    const stages = procurementWorkStages(
      {
        ...base,
        documents: [
          ...base.documents,
          document({ id: "oe-new", kind: "OE", uploadedAt: later }),
          document({ id: "o1-new", kind: "OFFER", vendorId: "v1", uploadedAt: later }),
        ],
      },
      "p1",
    );
    expect(stages.priceDeviation).toEqual({ status: "locked", note: "Butuh OE terkonfirmasi" });
    const offerOnly = procurementWorkStages(
      {
        ...base,
        documents: [
          ...base.documents,
          document({ id: "o1-new", kind: "OFFER", vendorId: "v1", uploadedAt: later }),
        ],
      },
      "p1",
    );
    expect(offerOnly.priceDeviation).toEqual({ status: "todo", note: "1 dari 2 vendor" });
  });

  it("names the most urgent state of OE and Vendor first", () => {
    const vendors = [vendor("v1", "PT Satu"), vendor("v2", "PT Dua")];
    const failed = draft({ vendorName: "PT Satu", failed: true });
    const drafted = document({ id: "a2", vendorId: "v2" });
    const subRows = (documents: DocumentRecord[], driveDrafts: WorkStageDraft[] = []) =>
      procurementWorkStages(data({ vendors, documents }), "p1", { driveDrafts }).documents;
    // v1 lacks its Rincian Penawaran throughout.
    expect(subRows([drafted], [failed]).vendors).toEqual({
      status: "error",
      note: "Gagal dibaca",
    });
    expect(subRows([drafted]).vendors).toEqual({ status: "pending", note: "1 perlu diperiksa" });
    expect(subRows([confirmed({ id: "a2", vendorId: "v2" })]).vendors).toEqual({
      status: "pending",
      note: "Dokumen kurang",
    });
    expect(
      subRows([
        confirmed({ id: "a1", vendorId: "v1" }),
        confirmed({ id: "a2", vendorId: "v2" }),
        confirmed({ id: "o1", kind: "OFFER", vendorId: "v1" }),
        confirmed({ id: "o2", kind: "OFFER", vendorId: "v2", supersededBy: "o3" }),
      ]).vendors,
    ).toEqual({ status: "pending", note: "Dokumen kurang" });
    const oe = (documents: DocumentRecord[], driveDrafts: WorkStageDraft[] = []) =>
      procurementWorkStages(data({ documents }), "p1", { driveDrafts }).documents.oe;
    expect(oe([document({ id: "oe", kind: "OE" })], [draft({ kind: "OE", failed: true })])).toEqual(
      { status: "error", note: "Gagal dibaca" },
    );
    expect(oe([document({ id: "oe", kind: "OE" })])).toEqual({
      status: "pending",
      note: "Perlu diperiksa",
    });
    expect(
      oe([confirmed({ id: "oe", kind: "OE", removedAt: "2026-11-02T00:00:00.000Z" })]),
    ).toEqual({ status: "todo", note: "Belum ada" });
    expect(oe([confirmed({ id: "oe", kind: "OE" })])).toEqual({
      status: "done",
      note: "Terkonfirmasi",
    });
  });

  it("is done for Dokumen only when the OE and every Vendor document are confirmed", () => {
    expect(procurementWorkStages(complete(), "p1").documents).toEqual({
      status: "done",
      note: "Terkonfirmasi",
      oe: { status: "done", note: "Terkonfirmasi" },
      vendors: { status: "done", note: "2 vendor" },
    });
    const base = complete();
    const noOe = { ...base, documents: base.documents.filter((d) => d.kind !== "OE") };
    expect(procurementWorkStages(noOe, "p1").documents).toMatchObject({
      status: "todo",
      note: "Belum ada OE",
    });
  });

  it("lists Dokumen, HEA and Harga Timpang in order, Dokumen with its OE and Vendor rows", () => {
    expect(workStageList(procurementWorkStages(data({}), "p1"))).toEqual([
      {
        key: "documents",
        label: "Dokumen",
        status: "todo",
        note: "Belum ada dokumen",
        rows: [
          { label: "OE", status: "todo", note: "Belum ada" },
          { label: "Vendor", status: "todo", note: "Belum ada" },
        ],
      },
      { key: "hea", label: "HEA", status: "locked", note: "Butuh Form A5 terkonfirmasi" },
      {
        key: "priceDeviation",
        label: "Harga Timpang",
        status: "locked",
        note: "Butuh OE terkonfirmasi",
      },
    ]);
  });

  describe("the next Tahap Kerja", () => {
    const next = (state: ProcurementData, extras = {}) =>
      nextWorkStage(procurementWorkStages(state, "p1", extras));

    it("is Dokumen for an empty Pengadaan and while documents wait to be checked", () => {
      expect(next(data({}))).toBe("documents");
      expect(
        next(data({ vendors: [vendor("v1")], documents: [document({ vendorId: "v1" })] })),
      ).toBe("documents");
    });

    it("is HEA once Dokumen is done and no Hasil Evaluasi HEA exists", () => {
      expect(next(complete())).toBe("hea");
    });

    it("puts a stage that needs work before one still to do", () => {
      // Every document confirmed, the latest Hasil Evaluasi HEA partial: HEA needs work.
      const partial = { ...complete(), snapshots: [hea("PARTIAL", "2026-11-02")] };
      expect(next(partial)).toBe("hea");
      // A Form A5 still a Draft keeps Dokumen first even with HEA still to do.
      const base = complete();
      const draftA5 = {
        ...base,
        documents: base.documents.map((d) =>
          d.id === "a1" ? { ...d, status: "REVIEW_REQUIRED" as const } : d,
        ),
      };
      expect(next(draftA5)).toBe("documents");
    });

    it("never picks a locked stage, and is none when nothing is left to do", () => {
      // OE failed to read: Dokumen needs work, Harga Timpang locked.
      const failed = data({ vendors: [vendor("v1")] });
      expect(next(failed, { driveDrafts: [draft({ kind: "OE", failed: true })] })).toBe(
        "documents",
      );
      const evaluated = { ...complete(), snapshots: [hea("COMPLETE", "2026-11-02")] };
      expect(next(evaluated)).toBeUndefined();
    });
  });
});
